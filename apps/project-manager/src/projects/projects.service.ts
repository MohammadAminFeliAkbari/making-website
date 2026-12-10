import { Injectable, NotFoundException, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ProjectStatus } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { cp, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { basename, isAbsolute, resolve, sep } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { PrismaService } from '../../../../libs/database/src/prisma.service';
import { createEvent } from '../../../../libs/common/src/contracts/create-event';
import { EventTypes } from '../../../../libs/common/src/contracts/event.contract';
import { EventBusService } from '../../../../libs/messaging/src/rabbitmq-event-bus.service';
import { ProjectBuildService } from './project-build.service';
import { BillingEligibilityService } from './billing-eligibility.service';

const execFileAsync = promisify(execFile);
const safeProjectSelect = { id: true, name: true, folderName: true, status: true, buildStatus: true, runtimeStatus: true, previewPort: true, previewUrl: true, buildStartedAt: true, buildCompletedAt: true, runtimeStartedAt: true, lastBuildError: true, createdAt: true, updatedAt: true } as const;

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly events: EventBusService,
    private readonly buildRuntime: ProjectBuildService,
    private readonly billing: BillingEligibilityService,
  ) {}

  private templatesRoot() {
    return resolve(this.config.get<string>('TEMPLATES_ROOT', resolve(process.cwd(), 'templates')));
  }

  async listTemplates() {
    const root = this.templatesRoot();
    const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
    return entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith('.')).map((entry) => ({ id: entry.name, name: entry.name })).sort((a, b) => a.name.localeCompare(b.name));
  }

  async create(userId: string, name: string, templateId?: string) {
    const id = randomUUID();
    const folderName = `project-${id}`;
    const root = resolve(this.config.get<string>('WORKSPACES_ROOT', resolve(process.cwd(), 'workspaces')));
    const availableTemplates = await this.listTemplates();
    const selectedTemplate = templateId ?? availableTemplates[0]?.id;
    if (!selectedTemplate || !availableTemplates.some((template) => template.id === selectedTemplate)) {
      throw new NotFoundException('Template not found');
    }
    const template = resolve(this.templatesRoot(), selectedTemplate);
    const destination = resolve(root, folderName);
    if (!isAbsolute(root) || !isAbsolute(template) || !destination.startsWith(root + sep)) {
      throw new InternalServerErrorException('Workspace configuration is invalid');
    }
    if (!template.startsWith(this.templatesRoot() + sep) || !(await stat(template)).isDirectory()) {
      throw new NotFoundException('Template not found');
    }

    let projectCreated = false;
    try {
      await mkdir(root, { recursive: true });
      await this.prisma.project.create({ data: { id, name: name.trim(), folderName, status: ProjectStatus.CREATING } });
      projectCreated = true;
      await cp(template, destination, {
        recursive: true,
        filter: (source) => !['node_modules', 'dist', '.git'].includes(basename(source)),
      });
      await this.prisma.$transaction([
        this.prisma.projectUser.create({ data: { projectId: id, userId } }),
        this.prisma.project.update({ where: { id }, data: { status: ProjectStatus.READY } }),
      ]);
      try { await execFileAsync('git', ['init'], { cwd: destination }); } catch { /* git is optional */ }
      const project = await this.prisma.project.findUniqueOrThrow({ where: { id }, select: safeProjectSelect });
      await this.events.publish(createEvent(EventTypes.projectCreated, { ...project, userId }));
      return project;
    } catch (error) {
      await rm(destination, { recursive: true, force: true }).catch(() => undefined);
      if (projectCreated) await this.prisma.project.update({ where: { id }, data: { status: ProjectStatus.FAILED } }).catch(() => undefined);
      throw error;
    }
  }

  list(userId: string) {
    return this.prisma.project.findMany({
      where: { owner: { is: { userId } } }, select: safeProjectSelect, orderBy: { createdAt: 'desc' },
    });
  }

  async get(userId: string, id: string) {
    const project = await this.prisma.project.findFirst({ where: { id, owner: { is: { userId } } }, select: safeProjectSelect });
    if (!project) throw new NotFoundException('Project not found');
    return project;
  }

  async delete(userId: string, id: string) {
    const project = await this.prisma.project.findFirst({ where: { id, owner: { is: { userId } } }, select: safeProjectSelect });
    if (!project) throw new NotFoundException('Project not found');
    await this.buildRuntime.stop(userId, id);
    const root = resolve(this.config.get<string>('WORKSPACES_ROOT', resolve(process.cwd(), 'workspaces')));
    const folder = resolve(root, project.folderName);
    if (!folder.startsWith(root + sep)) throw new InternalServerErrorException('Invalid project folder');
    await rm(folder, { recursive: true, force: true });
    await this.prisma.project.delete({ where: { id } });
    await this.events.publish(createEvent(EventTypes.projectDeleted, { projectId: id, userId }));
    return { id, deleted: true };
  }

  async generate(userId: string, id: string, prompt: string) {
    const project = await this.prisma.project.findFirst({ where: { id, owner: { is: { userId } } }, select: safeProjectSelect });
    if (!project) throw new NotFoundException('Project not found');
    await this.billing.assertEligible(userId);
    const generationId = randomUUID();
    await this.events.publish(createEvent(EventTypes.generationRequested, {
      generationId, projectId: id, userId, prompt: prompt.trim(), folderName: project.folderName,
    }));
    await this.prisma.project.update({ where: { id }, data: { status: ProjectStatus.GENERATING } });
    return { generationId, status: 'QUEUED' };
  }

  async handleGenerationEvent(eventType: string, payload: { projectId?: string }) {
    if (!payload.projectId) return;
    await this.prisma.project.updateMany({
      where: { id: payload.projectId },
      data: { status: eventType === EventTypes.generationCompleted ? ProjectStatus.READY : ProjectStatus.FAILED },
    });
  }
}
