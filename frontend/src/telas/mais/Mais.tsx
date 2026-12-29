import { Settings } from 'lucide-react';
import { Link } from 'react-router';
import { usePessoa } from '../../api/pessoa.ts';
import { BotaoDeSair } from '../../moldura/BotaoDeSair.tsx';
import { BARRA, type ItemDoMenu, MENU } from '../../moldura/menu.ts';
import { Icone } from '../../ui/Icone.tsx';
import { Pagina, Pilha } from '../../ui/Pecas.tsx';
import './mais.css';

const CONFIGURACOES = '/configuracoes';
/** Dois blocos de seis: três por linha no celular, seis no tablet, e nunca sobra um buraco. */
const DINHEIRO = ['/contas', '/cartoes', '/contas-fixas', '/reservas', '/emprestimos', '/planejamento'];
const FERRAMENTAS = ['/assistente', '/importar', '/registro-automatico', '/exportar', '/planilha', '/categorias'];

const TODOS = new Map(MENU.flatMap((g) => g.itens).map((i) => [i.para, i]));
const pegar = (quais: readonly string[]) => quais.map((q) => TODOS.get(q)).filter((i): i is ItemDoMenu => i !== undefined);
// Tela nova no menu que ninguém pôs aqui: aparece no fim, para não sumir do celular.
const JA_TEM = new Set([...DINHEIRO, ...FERRAMENTAS, CONFIGURACOES, ...BARRA.map((i) => i.para)]);
const GRUPOS = [
  { titulo: 'Seu dinheiro', itens: pegar(DINHEIRO) },
  { titulo: 'Ferramentas', itens: [...pegar(FERRAMENTAS), ...[...TODOS.values()].filter((i) => !JA_TEM.has(i.para))] },
];

/** No celular: tudo o que não cabe na barra de baixo, numa tela só. */
export default function Mais() {
  const pessoa = usePessoa();
  return (
    <Pagina titulo="Mais">
      <Pilha folga={5}>
        <Link to={CONFIGURACOES} className="cartao cartao-toque mais-pessoa">
          <span className="avatar" aria-hidden="true">
            {pessoa.nome.charAt(0).toUpperCase()}
          </span>
          <span className="mais-nome">
            <b>{pessoa.nome}</b>
            <small>Configurações</small>
          </span>
          <Icone de={Settings} tamanho="medio" />
        </Link>
        {GRUPOS.map((g) => (
          <section key={g.titulo} aria-label={g.titulo}>
            <h2 className="mais-titulo">{g.titulo}</h2>
            <ul className="cartao mais-grade">
              {g.itens.map((i) => (
                <li key={i.para}>
                  <Link to={i.para} className="mais-item">
                    <span className="mais-desenho">
                      <Icone de={i.icone} tamanho="medio" />
                    </span>
                    <span>{i.nome}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <BotaoDeSair />
      </Pilha>
    </Pagina>
  );
}
