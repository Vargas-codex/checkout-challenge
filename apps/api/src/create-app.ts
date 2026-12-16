import 'reflect-metadata';
import type { LogLevel } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

export interface CreateAppOptions {
  logger?: false | LogLevel[];
}

export async function createApp(options: CreateAppOptions = {}) {
  return NestFactory.create(AppModule, {
    logger: options.logger ?? ['error', 'warn', 'log'],
  });
}
