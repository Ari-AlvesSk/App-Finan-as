import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { MongoClient } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';

/** Só para desenvolver e testar. Em produção o banco é o do MONGODB_URI. */

/** Lê backend/.env, se existir. O que já está definido no terminal vale mais. */
export function lerEnvLocal(): void {
  const arquivo = path.resolve(import.meta.dirname, '../../.env');
  if (existsSync(arquivo)) process.loadEnvFile(arquivo);
}

/** A mesma linha de versão do Atlas grátis. */
export const VERSAO_DO_MONGO = '8.0.34';

/** Onde ficam o programa do MongoDB e os dados locais. São pesados: neste computador vão para o D. */
export function pastaDeTrabalho(): string {
  const escolhida = process.env['PASTA_DO_BANCO_LOCAL'];
  if (escolhida) return path.resolve(escolhida);
  if (existsSync('D:/Claude')) return path.resolve('D:/Claude/temp/controle-de-gastos');
  return path.join(os.homedir(), '.cache', 'controle-de-gastos');
}

/** Sobe um MongoDB com conjunto de réplicas de 1 nó, para ter transação igual ao Atlas. */
export async function iniciarMongo(p: { dados: string; porta?: number }): Promise<MongoMemoryReplSet> {
  await mkdir(p.dados, { recursive: true });
  return MongoMemoryReplSet.create({
    binary: { version: VERSAO_DO_MONGO, downloadDir: process.env['MONGOMS_DOWNLOAD_DIR'] ?? path.join(pastaDeTrabalho(), 'mongo-binario') },
    replSet: { count: 1, name: 'local', storageEngine: 'wiredTiger' },
    instanceOpts: [
      {
        ...(p.porta === undefined ? {} : { port: p.porta }),
        dbPath: p.dados,
        storageEngine: 'wiredTiger',
        // O notebook tem pouca folga: 250 MB de cache bastam.
        args: ['--wiredTigerCacheSizeGB', '0.25'],
      },
    ],
  });
}

/** Porta fixa: o conjunto de réplicas guarda o próprio endereço junto com os dados. */
export const PORTA_DO_MONGO = 37017;
const LOCAL = `mongodb://127.0.0.1:${PORTA_DO_MONGO}/?replicaSet=local`;

export interface BancoDeDesenvolvimento {
  uri: string;
  /** Diz de onde veio o banco, para mostrar na tela. */
  origem: string;
  fechar(): Promise<void>;
}

/**
 * O banco para trabalhar neste computador: o de MONGODB_URI, se existir, ou um local com os dados
 * guardados em disco. Se o local já estiver aberto por outro comando, usa o mesmo.
 */
export async function bancoDeDesenvolvimento(): Promise<BancoDeDesenvolvimento> {
  const escolhida = process.env['MONGODB_URI']?.trim();
  if (escolhida) return { uri: escolhida, origem: 'o banco de MONGODB_URI', fechar: async () => {} };
  const aberto = await quemEstaNaPorta();
  if (aberto === 'nosso') return { uri: LOCAL, origem: 'o banco local, que já estava aberto', fechar: async () => {} };
  if (aberto === 'outro') throw new Error(`A porta ${PORTA_DO_MONGO} está ocupada por outro programa. Feche ele ou defina MONGODB_URI.`);
  const dados = path.join(pastaDeTrabalho(), 'mongo-dados');
  process.stdout.write('Abrindo o banco local. Só na primeira vez ele é baixado, e aí leva alguns minutos.\n');
  const conjunto = await iniciarMongo({ dados, porta: PORTA_DO_MONGO });
  return { uri: LOCAL, origem: `um banco local, guardado em ${dados}`, fechar: async () => void (await conjunto.stop({ doCleanup: false })) };
}

async function quemEstaNaPorta(): Promise<'ninguem' | 'nosso' | 'outro'> {
  const ocupada = await new Promise<boolean>((responder) => {
    const tomada = net.connect({ host: '127.0.0.1', port: PORTA_DO_MONGO, timeout: 1000 });
    const acabar = (sim: boolean) => {
      tomada.destroy();
      responder(sim);
    };
    tomada.once('connect', () => acabar(true)).once('error', () => acabar(false)).once('timeout', () => acabar(false));
  });
  if (!ocupada) return 'ninguem';
  const cliente = new MongoClient(`mongodb://127.0.0.1:${PORTA_DO_MONGO}/?directConnection=true`, { serverSelectionTimeoutMS: 3000 });
  try {
    const { setName } = await cliente.db('admin').command({ hello: 1 });
    return setName === 'local' ? 'nosso' : 'outro';
  } catch {
    return 'outro';
  } finally {
    await cliente.close();
  }
}

/** Endereço neste próprio computador. */
export const ehLocal = (uri: string): boolean => /^mongodb:\/\/(?:[^@/]*@)?(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:[/?]|$)/.test(uri);
