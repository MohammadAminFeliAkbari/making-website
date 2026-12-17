import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { JwtAuthGuard } from '../../../../libs/auth/src/jwt-auth.guard';
import { RolesGuard } from '../../../../libs/auth/src/roles.guard';
import { PackagesController } from './packages.controller';
import { PackagesService } from './packages.service';
import { PaymentsService } from '../payments/payments.service';
import request from 'supertest';

describe('Credit package API', () => {
  let app: INestApplication;
  const packages = {
    create: vi.fn(), list: vi.fn(), find: vi.fn(), update: vi.fn(),
    deactivate: vi.fn(), updateStatus: vi.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [PackagesController],
      providers: [
        { provide: PackagesService, useValue: packages },
        { provide: PaymentsService, useValue: { purchasePackage: vi.fn(), purchaseHistory: vi.fn() } },
      ],
    })
      .overrideGuard(JwtAuthGuard).useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard).useValue({ canActivate: () => true })
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterAll(async () => app.close());
  beforeEach(() => vi.clearAllMocks());

  it('creates a validated package', async () => {
    packages.create.mockResolvedValue({ id: 'a', name: 'Starter', creditAmount: 10, price: '0.00' });
    await request(app.getHttpServer()).post('/api/packages').send({
      name: 'Starter', description: 'Free credits', creditAmount: 10, price: 0,
    }).expect(201).expect(({ body }) => expect(body.id).toBe('a'));
    expect(packages.create).toHaveBeenCalledWith(expect.objectContaining({ price: 0, creditAmount: 10 }));
  });

  it('rejects invalid credit amounts', async () => {
    await request(app.getHttpServer()).post('/api/packages').send({
      name: 'Starter', description: 'Credits', creditAmount: 0, price: 0,
    }).expect(400);
    expect(packages.create).not.toHaveBeenCalled();
  });

  it('lists packages through the admin listing route', async () => {
    packages.list.mockResolvedValue([{ id: 'a', isActive: false }]);
    await request(app.getHttpServer()).get('/api/packages/admin').expect(200)
      .expect(({ body }) => expect(body[0].isActive).toBe(false));
  });
});
