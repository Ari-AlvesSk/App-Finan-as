import { rm } from 'node:fs/promises';
import path from 'node:path';
import { MongoClient } from 'mongodb';
import type { TestProject } from 'vitest/node';
import { iniciarMongo, pastaDeTrabalho } from '../../src/dev/mongoLocal.ts';

declare module 'vitest' {
  export interface ProvidedContext {
    mongoUri: string;
  }
}

/** Um MongoDB de verdade para a execução inteira. Cada arquivo de teste usa um banco só dele. */
export default async function preparar(projeto: TestProject): Promise<() => Promise<void>> {
  const pasta = path.join(pastaDeTrabalho(), 'mongo-testes', String(process.pid));
  const conjunto = await iniciarMongo({ dados: pasta });
  // Os testes fixam o relógio. Sem isto, o banco apagaria sessões "vencidas" pela data de verdade.
  const cliente = new MongoClient(conjunto.getUri());
  await cliente.db('admin').command({ setParameter: 1, ttlMonitorEnabled: false });
  await cliente.close();
  projeto.provide('mongoUri', conjunto.getUri());
  return async () => {
    await conjunto.stop();
    await rm(pasta, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
}
