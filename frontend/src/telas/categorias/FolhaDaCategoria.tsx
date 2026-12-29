import { Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { pedir } from '../../api/cliente.ts';
import { atualizarNumeros } from '../../api/consultas.ts';
import { useReferencias } from '../../api/referencias.ts';
import type { Categoria } from '../../contrato/index.ts';
import { EscolhaDeCor, EscolhaDeIcone } from '../../ui/Aparencia.tsx';
import { avisar, avisarErro } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeTexto, Chips, Seletor } from '../../ui/Campos.tsx';
import { FolhaDeCategorias } from '../../ui/Escolhas.tsx';
import { Folha, useSaida } from '../../ui/Folha.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { escolher } from '../../ui/Perguntas.tsx';
import { novoId } from '../../util/ids.ts';

type Grupo = NonNullable<Categoria['grupo']>;
export const NOMES_DOS_GRUPOS: Record<Grupo, string> = { necessidade: 'Necessidade', desejo: 'Desejo', poupanca: 'Poupança' };

/** Criar, mudar ou tirar uma categoria. */
export function FolhaDaCategoria({ de, tipo: tipoNovo = 'despesa', mae, aoFechar }: { de?: Categoria; tipo?: Categoria['tipo']; /** Nasce dentro desta. */ mae?: Categoria; aoFechar: () => void }) {
  const [aberta, fechar] = useSaida(aoFechar);
  const refs = useReferencias();
  const formulario = useFormulario();
  const id = useId();
  const [novo] = useState(novoId);
  const tipo = de?.tipo ?? tipoNovo;
  const [nome, setNome] = useState(de?.nome ?? '');
  const [maeId, setMaeId] = useState(de ? (de.maeId ?? '') : (mae?.id ?? ''));
  const [grupo, setGrupo] = useState<Grupo>(de?.grupo ?? mae?.grupo ?? 'necessidade');
  const [icone, setIcone] = useState(de?.icone ?? mae?.icone ?? 'circle-ellipsis');
  const [cor, setCor] = useState(de?.cor ?? mae?.cor ?? 'azul');
  const [juntando, setJuntando] = useState(false);
  const filha = maeId !== '';
  const temFilhas = de !== undefined && refs.categorias.some((c) => c.maeId === de.id && !c.arquivada);
  const principais = refs.arvore(tipo).map((a) => a.mae).filter((c) => c.id !== de?.id);
  const corFinal = filha ? (refs.categoria(maeId)?.cor ?? cor) : cor;

  const salvar = async () => {
    if (!de) {
      const r = await formulario.enviar('criarCategoria', { corpo: { id: novo, nome, tipo, icone, ...(filha ? { maeId } : { cor }), ...(tipo === 'despesa' ? { grupo } : {}) } });
      if (!r) return;
      avisar(`Categoria ${r.categoria.nome} criada.`);
    } else {
      const corpo = {
        ...(nome !== de.nome ? { nome } : {}),
        ...(icone !== de.icone ? { icone } : {}),
        ...(!filha && cor !== de.cor ? { cor } : {}),
        ...(tipo === 'despesa' && grupo !== de.grupo ? { grupo } : {}),
        ...((maeId || null) !== de.maeId ? { maeId: maeId || null } : {}),
      };
      if (Object.keys(corpo).length > 0 && !(await formulario.enviar('mudarCategoria', { parametros: { id: de.id }, corpo }))) return;
      avisar('Mudança salva.');
    }
    fechar();
  };
  const apagar = async (moverPara?: string) => {
    if (!de) return;
    try {
      const r = await pedir('apagarCategoria', { parametros: { id: de.id }, busca: moverPara ? { moverPara } : {} });
      atualizarNumeros();
      avisar(moverPara ? `${de.nome} foi junto para ${refs.categoria(moverPara)?.nome ?? 'a outra'}.` : r.resultado === 'apagado' ? `${de.nome} foi apagada.` : `${de.nome} saiu das escolhas. O que já foi anotado continua com ela.`);
      fechar();
    } catch (erro) {
      avisarErro(erro);
    }
  };
  const tirar = async () => {
    if (!de) return;
    const qual = await escolher({
      titulo: `Tirar ${de.nome}?`,
      ...(temFilhas ? { texto: 'As que estão dentro dela vão junto.' } : {}),
      opcoes: [
        { valor: 'tirar', rotulo: 'Tirar das escolhas', detalhe: 'O que já foi anotado continua com ela nos relatórios.' },
        { valor: 'juntar', rotulo: 'Juntar com outra categoria', detalhe: 'Tudo o que já foi anotado muda para a que você escolher.' },
      ],
    });
    if (qual === 'tirar') await apagar();
    if (qual === 'juntar') setJuntando(true);
  };
  return (
    <Folha
      aberta={aberta}
      aoFechar={fechar}
      titulo={de ? 'Mudar categoria' : mae ? `Nova dentro de ${mae.nome}` : 'Nova categoria'}
      segurar={nome !== (de?.nome ?? '')}
      rodape={
        <Botao type="submit" form={id} jeito="principal" largo ocupado={formulario.ocupado}>
          {de ? 'Salvar mudança' : 'Criar categoria'}
        </Botao>
      }
    >
      <Formulario de={formulario} aoEnviar={salvar} id={id}>
        <CampoDeTexto rotulo="Nome" valor={nome} aoMudar={setNome} maxLength={40} autoFocus={!de} erro={formulario.erroDe('nome')} />
        {!temFilhas && !de?.fixa && <Seletor rotulo="Fica dentro de" vazio="Nenhuma: é principal" valor={maeId} opcoes={principais.map((c) => ({ valor: c.id, rotulo: c.nome }))} aoMudar={setMaeId} erro={formulario.erroDe('maeId')} />}
        {tipo === 'despesa' && (
          <Chips
            rotulo="Que tipo de gasto é"
            valor={grupo}
            aoMudar={setGrupo}
            opcoes={(Object.keys(NOMES_DOS_GRUPOS) as Grupo[]).map((g) => ({ valor: g, rotulo: NOMES_DOS_GRUPOS[g] }))}
            dica={grupo === 'necessidade' ? 'O que não dá para cortar: moradia, comida, transporte.' : grupo === 'desejo' ? 'O que é bom, mas dá para viver sem.' : 'Dinheiro guardado, investido ou dívida sendo paga.'}
            erro={formulario.erroDe('grupo')}
          />
        )}
        {!filha && <EscolhaDeCor valor={cor} aoMudar={setCor} />}
        <EscolhaDeIcone valor={icone} cor={corFinal} aoMudar={setIcone} />
        {de && !de.fixa && (
          <Botao jeito="perigo" icone={Trash2} onClick={() => void tirar()}>
            Tirar esta categoria
          </Botao>
        )}
      </Formulario>
      {de && <FolhaDeCategorias aberta={juntando} aoFechar={() => setJuntando(false)} tipo={tipo} valor={null} titulo={`Juntar ${de.nome} com`} fora={new Set([de.id, ...refs.categorias.filter((c) => c.maeId === de.id).map((c) => c.id)])} aoEscolher={(para) => void apagar(para)} />}
    </Folha>
  );
}
