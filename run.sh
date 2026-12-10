#!/bin/bash

npm run start:user-service:dev &
npm run start:ai-generation:dev &
npm run start:project-manager:dev &
npm run start:billing-service:dev &

cd front || exit 1
npm run dev &

wait
