import { WandSparkles } from 'lucide-react';
import { useId, useState } from 'react';
import { useReferencias } from '../../api/referencias.ts';
import { avisar } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeDinheiro, Chip } from '../../ui/Campos.tsx';
import { IconeDeCategoria } from '../../ui/Dinheiro.tsx';
import { Folha, useSaida } from '../../ui/Folha.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { Fila, Soma, Somas } from '../../ui/Pecas.tsx';
import { reais } from '../../util/dinheiro.ts';
import type { DadosDoPlano } from './Limites.tsx';

/** Sugestão redonda: a média arredondada para cima, de 10 em 10 reais. */
const redondo = (centavos: number) => Math.ceil(centavos / 10_00) * 10_00;

/** Limite do mês (categoriaId null) ou de uma categoria. */
export function FolhaDoLimite({ de: d, categoriaId, aoFechar }: { de: DadosDoPlano; categoriaId: string | null; aoFechar: () => void }) {
  const [aberta, fechar] = useSaida(aoFechar);
  const refs = useReferencias();
  const formulario = useFormulario();
  const atual = (categoriaId === null ? d.limiteGeral : d.limites.find((l) => l.categoriaId === categoriaId))?.limite ?? null;
  const [valor, setValor] = useState<number | null>(atual);
  const nome = categoriaId === null ? 'o mês' : (refs.categoria(categoriaId)?.nome ?? 'a categoria');
  const media = categoriaId === null ? d.gastoPorCategoria.reduce((s, g) => s + g.mediaTresMeses, 0) : (d.gastoPorCategoria.find((g) => g.categoriaId === categoriaId)?.mediaTresMeses ?? 0);
  const salvar = async (novo: number | null) => {
    if (novo === atual) return fechar();
    if (!(await formulario.enviar('mudarLimites', { corpo: { limites: [{ categoriaId, valor: novo }] } }))) return;
    avisar(novo === null ? 'Limite tirado.' : `Limite de ${reais(novo)} salvo.`);
    fechar();
  };
  return (
    <Folha aberta={aberta} aoFechar={fechar} titulo={`Limite para ${nome}`} largura="pequena">
      <Formulario de={formulario} aoEnviar={() => (valor === null ? formulario.recusar({ valor: 'Escreva o limite.' }) : salvar(valor))}>
        <CampoDeDinheiro rotulo="Quanto quer gastar por mês, no máximo" grande autoFocus valor={valor} aoMudar={setValor} erro={formulario.erroDe('valor', 'limites.0.valor')} />
        {media > 0 && (
          <Fila>
            <Chip icone={WandSparkles} ligado={valor === redondo(media)} onClick={() => setValor(redondo(media))}>
              {reais(redondo(media), { semCentavos: true })}, perto da sua média
            </Chip>
          </Fila>
        )}
        <p className="texto-suave texto-pequeno">
          {media > 0 && `Nos últimos 3 meses foram ${reais(media)} por mês. `}O limite vale para todos os meses, até você mudar.
        </p>
        <Botao type="submit" jeito="principal" largo ocupado={formulario.ocupado}>
          Salvar limite
        </Botao>
        {atual !== null && (
          <Botao jeito="perigo" largo disabled={formulario.ocupado} onClick={() => void salvar(null)}>
            Tirar limite
          </Botao>
        )}
      </Formulario>
    </Folha>
  );
}

/** Todas as categorias de uma vez, com a média da pessoa como sugestão. */
export function MontarLimites({ de: d, aoFechar }: { de: DadosDoPlano; aoFechar: () => void }) {
  const [aberta, fechar] = useSaida(aoFechar);
  const refs = useReferencias();
  const formulario = useFormulario();
  const id = useId();
  const antes = new Map(d.limites.map((l) => [l.categoriaId, l.limite]));
  const medias = new Map(d.gastoPorCategoria.map((g) => [g.categoriaId, g.mediaTresMeses]));
  const [valores, setValores] = useState<ReadonlyMap<string, number | null>>(antes);
  const categorias = refs
    .arvore('despesa')
    .map((a) => a.mae)
    .sort((a, b) => (medias.get(b.id) ?? 0) - (medias.get(a.id) ?? 0));
  const soma = [...valores.values()].reduce<number>((s, v) => s + (v ?? 0), 0);
  const preencher = () => setValores(new Map(categorias.map((c) => [c.id, valores.get(c.id) ?? (medias.get(c.id) ? redondo(medias.get(c.id) ?? 0) : null)])));
  const mudaram = categorias.filter((c) => (valores.get(c.id) ?? null) !== (antes.get(c.id) ?? null));
  return (
    <Folha
      aberta={aberta}
      aoFechar={fechar}
      titulo="Limite de cada categoria"
      segurar={mudaram.length > 0}
      rodape={
        <Botao type="submit" form={id} jeito="principal" largo ocupado={formulario.ocupado}>
          Salvar limites
        </Botao>
      }
    >
      <Formulario
        de={formulario}
        id={id}
        aoEnviar={async () => {
          if (mudaram.length > 0) {
            if (!(await formulario.enviar('mudarLimites', { corpo: { limites: mudaram.map((c) => ({ categoriaId: c.id, valor: valores.get(c.id) ?? null })) } }))) return;
            avisar('Limites salvos.');
          }
          fechar();
        }}
      >
        <p className="texto-suave">Preencha só as que quiser controlar. Vazio quer dizer sem limite.</p>
        {[...medias.values()].some((m) => m > 0) && (
          <Botao icone={WandSparkles} onClick={preencher}>
            Preencher com a minha média
          </Botao>
        )}
        <ul className="montar">
          {categorias.map((c) => (
            <li key={c.id}>
              <IconeDeCategoria de={c} tamanho="pequeno" />
              <span>
                {c.nome}
                {(medias.get(c.id) ?? 0) > 0 && <small>média {reais(medias.get(c.id) ?? 0, { semCentavos: true })}</small>}
              </span>
              <CampoDeDinheiro rotulo={`Limite para ${c.nome}`} semRotulo valor={valores.get(c.id) ?? null} aoMudar={(v) => setValores(new Map(valores).set(c.id, v))} />
            </li>
          ))}
        </ul>
        <Somas>
          <Soma rotulo="Soma dos limites" forte>
            {reais(soma)}
          </Soma>
          {d.limiteGeral && <Soma rotulo="Limite do mês">{reais(d.limiteGeral.limite)}</Soma>}
        </Somas>
      </Formulario>
    </Folha>
  );
}
