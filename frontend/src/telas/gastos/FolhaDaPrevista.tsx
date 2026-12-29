import { CalendarX2, Check, PencilLine } from 'lucide-react';
import { useState } from 'react';
import { pedir } from '../../api/cliente.ts';
import { atualizarNumeros } from '../../api/consultas.ts';
import { useHoje } from '../../api/pessoa.ts';
import { type Onde, deOnde, paraOnde, useReferencias } from '../../api/referencias.ts';
import type { OcorrenciaPrevista } from '../../contrato/index.ts';
import { avisar, avisarErro } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeData, CampoDeDinheiro } from '../../ui/Campos.tsx';
import { Dinheiro, IconeDeCategoria } from '../../ui/Dinheiro.tsx';
import { ChipsDeOnde } from '../../ui/Escolhas.tsx';
import { Folha } from '../../ui/Folha.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { Etiqueta, Fila, Pilha } from '../../ui/Pecas.tsx';
import { type Data, dataFalada } from '../../util/datas.ts';
import { reais } from '../../util/dinheiro.ts';
import { avisarApagado } from './apagar.ts';

/** Diz que a conta foi paga (ou a renda chegou), com desfazer. */
export async function confirmarPrevista(p: OcorrenciaPrevista, corpo: { valor?: number; data?: Data; contaId?: string; cartaoId?: string }): Promise<void> {
  const r = await pedir('confirmarOcorrencia', { parametros: { id: p.recorrenciaId, ocorrencia: p.ocorrencia }, corpo });
  atualizarNumeros();
  avisar(p.tipo === 'receita' ? `${p.descricao}: recebido.` : `${p.descricao}: ${r.lancamento.cartaoId ? 'lançado na fatura' : 'pago'}.`, {
    acoes: [
      {
        rotulo: 'Desfazer',
        fazer: () => {
          pedir('apagarLancamento', { parametros: { id: r.lancamento.id }, busca: {} })
            .then(() => {
              atualizarNumeros();
              avisar('Pronto, voltou a ficar em aberto.');
            })
            .catch(avisarErro);
        },
      },
    ],
  });
}

/** Dá para confirmar com um toque só: tem valor e não passou da data. */
export const confirmaDireto = (p: Pick<OcorrenciaPrevista, 'valor' | 'atrasada'>): boolean => p.valor !== null && !p.atrasada;

type Passo = 'ver' | 'confirmar' | 'mudar';

/** O que fazer com uma conta fixa que ainda não foi confirmada: pagar, pular ou mudar só este mês. */
export function FolhaDaPrevista({ de: p, aoFechar, comecar = 'ver' }: { de: OcorrenciaPrevista; aoFechar: () => void; comecar?: Passo }) {
  const [aberta, setAberta] = useState(true);
  const [passo, setPasso] = useState<Passo>(comecar);
  const [pulando, setPulando] = useState(false);
  const hoje = useHoje();
  const refs = useReferencias();
  const entrada = p.tipo === 'receita';
  const fechar = () => {
    setAberta(false);
    setTimeout(aoFechar, 200);
  };
  const pular = async () => {
    setPulando(true);
    try {
      const parametros = { id: p.recorrenciaId, ocorrencia: p.ocorrencia };
      await pedir('pularOcorrencia', { parametros });
      atualizarNumeros();
      fechar();
      avisar(`${p.descricao}: pulei desta vez.`, {
        acoes: [
          {
            rotulo: 'Desfazer',
            fazer: () => {
              pedir('voltarOcorrencia', { parametros })
                .then(() => {
                  atualizarNumeros();
                  avisarApagado({ quantidade: 0, desfazerId: null }, 'Pronto, voltou.');
                })
                .catch(avisarErro);
            },
          },
        ],
      });
    } catch (erro) {
      avisarErro(erro);
    } finally {
      setPulando(false);
    }
  };
  return (
    <Folha aberta={aberta} aoFechar={fechar} titulo={passo === 'mudar' ? 'Mudar só desta vez' : p.descricao}>
      {passo === 'ver' && (
        <Pilha folga={5}>
          <div className="detalhe-topo">
            <IconeDeCategoria de={refs.categoria(p.categoriaId)} tamanho="grande" />
            <p className="detalhe-valor">{p.valor === null ? 'Sem valor' : <Dinheiro valor={p.valor} />}</p>
            <p className="texto-suave">
              {entrada ? 'Cai' : 'Vence'}: {dataFalada(p.data, hoje)}
              {p.estimado && p.valor !== null ? '. O valor é uma estimativa.' : ''}
            </p>
            {p.atrasada && <Etiqueta tom="ruim">{entrada ? 'Ainda não chegou' : 'Atrasada'}</Etiqueta>}
          </div>
          <Botao jeito="principal" largo icone={Check} onClick={() => setPasso('confirmar')}>
            {entrada ? 'Já recebi' : p.cartaoId ? 'Lançar na fatura' : 'Já paguei'}
          </Botao>
          <Fila>
            <Botao icone={PencilLine} onClick={() => setPasso('mudar')}>
              Mudar só desta vez
            </Botao>
            <Botao icone={CalendarX2} onClick={pular} ocupado={pulando}>
              Pular desta vez
            </Botao>
          </Fila>
        </Pilha>
      )}
      {passo === 'confirmar' && <Confirmar de={p} hoje={hoje} pronto={fechar} />}
      {passo === 'mudar' && <Mudar de={p} pronto={fechar} />}
    </Folha>
  );
}

function Confirmar({ de: p, hoje, pronto }: { de: OcorrenciaPrevista; hoje: Data; pronto: () => void }) {
  const [valor, setValor] = useState(p.valor);
  // Numa atrasada, o mais comum é ter pago só hoje.
  const [data, setData] = useState(p.data < hoje && p.atrasada ? hoje : p.data > hoje ? hoje : p.data);
  const [onde, setOnde] = useState<Onde | null>(paraOnde(p));
  const formulario = useFormulario();
  const entrada = p.tipo === 'receita';
  return (
    <Formulario
      de={formulario}
      aoEnviar={async () => {
        if (!valor) return formulario.recusar({ valor: 'Escreva o valor.' });
        const feito = await formulario.executar(async () => {
          await confirmarPrevista(p, { valor, data, ...deOnde(onde) });
          return true;
        });
        if (feito) pronto();
      }}
    >
      <CampoDeDinheiro rotulo={entrada ? 'Quanto entrou' : 'Quanto foi'} grande valor={valor} aoMudar={setValor} erro={formulario.erroDe('valor')} autoFocus={p.valor === null} dica={p.valor !== null && valor !== p.valor ? `O previsto era ${reais(p.valor)}` : undefined} />
      <CampoDeData rotulo={entrada ? 'Quando entrou' : 'Quando foi pago'} valor={data} aoMudar={setData} erro={formulario.erroDe('data')} />
      <ChipsDeOnde rotulo={entrada ? 'Em qual conta' : 'Como pagou'} soContas={entrada} valor={onde} aoMudar={setOnde} erro={formulario.erroDe('contaId', 'cartaoId')} />
      <Botao type="submit" jeito="principal" largo ocupado={formulario.ocupado}>
        {entrada ? 'Confirmar que recebi' : 'Confirmar pagamento'}
      </Botao>
    </Formulario>
  );
}

function Mudar({ de: p, pronto }: { de: OcorrenciaPrevista; pronto: () => void }) {
  const [valor, setValor] = useState(p.valor);
  const [data, setData] = useState(p.data);
  const formulario = useFormulario();
  return (
    <Formulario
      de={formulario}
      aoEnviar={async () => {
        const r = await formulario.enviar('mudarOcorrencia', { parametros: { id: p.recorrenciaId, ocorrencia: p.ocorrencia }, corpo: { ...(valor !== p.valor ? { valor } : {}), ...(data !== p.data ? { data } : {}) } });
        if (!r) return;
        avisar(`${p.descricao}: mudei só desta vez.`);
        pronto();
      }}
    >
      <p className="texto-suave">Os outros meses continuam como estão.</p>
      <CampoDeDinheiro rotulo="Valor" valor={valor} aoMudar={setValor} erro={formulario.erroDe('valor')} />
      <CampoDeData rotulo={p.tipo === 'receita' ? 'Dia em que cai' : 'Vencimento'} valor={data} aoMudar={setData} erro={formulario.erroDe('data')} />
      <Botao type="submit" jeito="principal" largo ocupado={formulario.ocupado} disabled={valor === p.valor && data === p.data}>
        Salvar só esta vez
      </Botao>
    </Formulario>
  );
}
