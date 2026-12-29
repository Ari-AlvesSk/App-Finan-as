import { useId, useState } from 'react';
import { useHoje } from '../../api/pessoa.ts';
import { useReferencias } from '../../api/referencias.ts';
import type { Reserva } from '../../contrato/index.ts';
import { EscolhaDeCor, EscolhaDeIcone } from '../../ui/Aparencia.tsx';
import { avisar } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeData, CampoDeDinheiro, CampoDeTexto, Seletor } from '../../ui/Campos.tsx';
import { Folha, useSaida } from '../../ui/Folha.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { novoId } from '../../util/ids.ts';

/** Criar ou mudar uma reserva. */
export function FolhaDaReserva({ de, aoFechar }: { de?: Reserva; aoFechar: () => void }) {
  const [aberta, fechar] = useSaida(aoFechar);
  const hoje = useHoje();
  const refs = useReferencias();
  const formulario = useFormulario();
  const id = useId();
  const [novo] = useState(novoId);
  const [nome, setNome] = useState(de?.nome ?? '');
  const [meta, setMeta] = useState(de?.meta ?? null);
  const [data, setData] = useState(de?.dataDaMeta ?? '');
  const [conta, setConta] = useState(de?.contaId ?? '');
  const [guardado, setGuardado] = useState<number | null>(null);
  const [icone, setIcone] = useState(de?.icone ?? 'piggy-bank');
  const [cor, setCor] = useState(de?.cor ?? 'esmeralda');
  const contas = refs.contas.filter((c) => !c.arquivada || c.id === conta);
  const meses = data && data > hoje ? Math.max(1, (Number(data.slice(0, 4)) - Number(hoje.slice(0, 4))) * 12 + Number(data.slice(5, 7)) - Number(hoje.slice(5, 7))) : null;
  const salvar = async () => {
    const campos = { nome, meta, dataDaMeta: data || null, contaId: conta || null, icone, cor };
    const r = de ? await formulario.enviar('mudarReserva', { parametros: { id: de.id }, corpo: campos }) : await formulario.enviar('criarReserva', { corpo: { id: novo, ...campos, guardado } });
    if (!r) return;
    avisar(de ? 'Mudança salva.' : `Reserva ${r.reserva.nome} criada.`);
    fechar();
  };
  return (
    <Folha
      aberta={aberta}
      aoFechar={fechar}
      titulo={de ? 'Mudar reserva' : 'Nova reserva'}
      segurar={nome !== (de?.nome ?? '') || meta !== (de?.meta ?? null)}
      rodape={
        <Botao type="submit" form={id} jeito="principal" largo ocupado={formulario.ocupado}>
          {de ? 'Salvar mudança' : 'Criar reserva'}
        </Botao>
      }
    >
      <Formulario de={formulario} aoEnviar={salvar} id={id}>
        <CampoDeTexto rotulo="Para que é" valor={nome} aoMudar={setNome} maxLength={40} placeholder="Viagem, emergência, celular novo" erro={formulario.erroDe('nome')} />
        <CampoDeDinheiro rotulo="Quanto quer juntar" valor={meta} aoMudar={setMeta} dica="Pode deixar vazio e ir guardando." erro={formulario.erroDe('meta')} />
        <CampoDeData rotulo="Até quando" valor={data} aoMudar={setData} dica={meses !== null && meta !== null ? `Daqui a ${meses === 1 ? '1 mês' : `${meses} meses`}. O app diz quanto guardar por mês.` : 'Pode deixar vazio.'} erro={formulario.erroDe('dataDaMeta')} min={de ? undefined : hoje} />
        {!de && <CampoDeDinheiro rotulo="Já tem quanto guardado" valor={guardado} aoMudar={setGuardado} erro={formulario.erroDe('guardado')} />}
        {contas.length > 0 && <Seletor rotulo="Em qual conta está o dinheiro" vazio="Prefiro não dizer" valor={conta} opcoes={contas.map((c) => ({ valor: c.id, rotulo: c.nome }))} aoMudar={setConta} erro={formulario.erroDe('contaId')} />}
        <EscolhaDeCor valor={cor} aoMudar={setCor} />
        <EscolhaDeIcone valor={icone} cor={cor} aoMudar={setIcone} />
      </Formulario>
    </Folha>
  );
}
