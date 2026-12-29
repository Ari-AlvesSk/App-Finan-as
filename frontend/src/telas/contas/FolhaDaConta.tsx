import { useId, useState } from 'react';
import { mudarPerfil, useHoje, usePessoa } from '../../api/pessoa.ts';
import type { Conta } from '../../contrato/index.ts';
import { CampoDeBanco, EscolhaDeCor, nomeDoBanco } from '../../ui/Aparencia.tsx';
import { avisar } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeData, CampoDeDinheiro, CampoDeTexto, Chips, Interruptor } from '../../ui/Campos.tsx';
import { Folha, useSaida } from '../../ui/Folha.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { novoId } from '../../util/ids.ts';

export type TipoDeConta = Conta['tipo'];
export const TIPOS_DE_CONTA: readonly { valor: TipoDeConta; rotulo: string }[] = [
  { valor: 'corrente', rotulo: 'Conta corrente' },
  { valor: 'poupanca', rotulo: 'Poupança' },
  { valor: 'dinheiro', rotulo: 'Dinheiro vivo' },
  { valor: 'vale', rotulo: 'Vale' },
  { valor: 'investimento', rotulo: 'Investimento' },
  { valor: 'outra', rotulo: 'Outra' },
];
export const nomeDoTipo = (t: TipoDeConta): string => TIPOS_DE_CONTA.find((x) => x.valor === t)?.rotulo ?? '';

/** Vale e investimento não são dinheiro livre para o dia a dia. */
const somaNormalmente = (t: TipoDeConta) => t !== 'vale' && t !== 'investimento';

/** Criar ou mudar uma conta. */
export function FolhaDaConta({ de, aoFechar, bancoInicial = null, aoCriar }: { de?: Conta; aoFechar: () => void; bancoInicial?: string | null; aoCriar?: (id: string) => void }) {
  const [aberta, fechar] = useSaida(aoFechar);
  const hoje = useHoje();
  const pessoa = usePessoa();
  const formulario = useFormulario();
  const id = useId();
  const [novo] = useState(novoId);
  const [nome, setNome] = useState(de?.nome ?? nomeDoBanco(bancoInicial) ?? '');
  const [tipo, setTipo] = useState<TipoDeConta>(de?.tipo ?? 'corrente');
  const [banco, setBanco] = useState(de?.instituicao ?? bancoInicial);
  const [cor, setCor] = useState(de?.cor ?? null);
  const [saldo, setSaldo] = useState<number | null>(de ? de.saldoInicial : null);
  const [desde, setDesde] = useState(de?.saldoInicialData ?? hoje);
  const [soma, setSoma] = useState<boolean | null>(de?.incluirNoSaldo ?? null);
  const [principal, setPrincipal] = useState(de?.id === pessoa.contaPadraoId);
  const [avancado, setAvancado] = useState(false);
  const somar = soma ?? somaNormalmente(tipo);
  const semBanco = tipo === 'dinheiro';

  const escolherBanco = (chave: string | null) => {
    // Sem nome ainda, ou com o nome do banco anterior: acompanha a escolha.
    if (nome.trim() === '' || nome === nomeDoBanco(banco)) setNome(nomeDoBanco(chave) ?? '');
    setBanco(chave);
  };
  const salvar = async () => {
    const instituicao = semBanco ? null : banco;
    if (!de) {
      const r = await formulario.enviar('criarConta', { corpo: { id: novo, nome, tipo, instituicao, cor, saldoInicial: saldo ?? 0, incluirNoSaldo: somar } });
      if (!r) return;
      avisar(`${r.conta.nome} criada.`);
      aoCriar?.(r.conta.id);
    } else {
      const corpo = {
        ...(nome !== de.nome ? { nome } : {}),
        ...(tipo !== de.tipo ? { tipo } : {}),
        ...(instituicao !== de.instituicao ? { instituicao } : {}),
        ...(cor !== de.cor ? { cor } : {}),
        ...(somar !== de.incluirNoSaldo ? { incluirNoSaldo: somar } : {}),
        ...(saldo !== null && saldo !== de.saldoInicial ? { saldoInicial: saldo } : {}),
        ...(desde !== de.saldoInicialData ? { saldoInicialData: desde } : {}),
      };
      if (Object.keys(corpo).length > 0 && !(await formulario.enviar('mudarConta', { parametros: { id: de.id }, corpo }))) return;
      if (principal && de.id !== pessoa.contaPadraoId && !(await formulario.executar(() => mudarPerfil({ contaPadraoId: de.id })))) return;
      avisar('Mudança salva.');
    }
    fechar();
  };
  return (
    <Folha
      aberta={aberta}
      aoFechar={fechar}
      titulo={de ? 'Mudar conta' : 'Nova conta'}
      segurar={nome !== (de?.nome ?? nomeDoBanco(bancoInicial) ?? '') || saldo !== (de?.saldoInicial ?? null)}
      rodape={
        <Botao type="submit" form={id} jeito="principal" largo ocupado={formulario.ocupado}>
          {de ? 'Salvar mudança' : 'Criar conta'}
        </Botao>
      }
    >
      <Formulario de={formulario} aoEnviar={salvar} id={id}>
        <Chips rotulo="Tipo" rolar opcoes={TIPOS_DE_CONTA} valor={tipo} aoMudar={setTipo} />
        {!semBanco && <CampoDeBanco valor={banco} aoMudar={escolherBanco} erro={formulario.erroDe('instituicao')} />}
        <CampoDeTexto rotulo="Nome" valor={nome} aoMudar={setNome} maxLength={40} placeholder={semBanco ? 'Carteira' : 'Nubank, conta do trabalho'} erro={formulario.erroDe('nome')} />
        {!de && <CampoDeDinheiro rotulo="Quanto tem nela agora" negativo valor={saldo} aoMudar={setSaldo} dica="Se estiver devendo, comece com o sinal de menos." erro={formulario.erroDe('saldoInicial')} />}
        <Interruptor rotulo="Somar no saldo do Início" dica={somar ? 'O dinheiro dela conta como livre para gastar.' : 'Ela fica de fora do saldo e do quanto você pode gastar por dia.'} ligado={somar} aoMudar={setSoma} />
        {de && de.id !== pessoa.contaPadraoId && <Interruptor rotulo="Conta principal" dica="É a escolhida quando você não diz de onde saiu o dinheiro." ligado={principal} aoMudar={setPrincipal} />}
        {(semBanco || !banco) && <EscolhaDeCor valor={cor} aoMudar={setCor} />}
        {de && !avancado && (
          <Botao jeito="discreto" onClick={() => setAvancado(true)}>
            Corrigir o saldo do começo
          </Botao>
        )}
        {de && avancado && (
          <>
            <CampoDeDinheiro rotulo="Saldo do começo" negativo valor={saldo} aoMudar={setSaldo} dica="Quanto tinha na conta no dia em que você começou a anotar." erro={formulario.erroDe('saldoInicial')} />
            <CampoDeData rotulo="Começou em" max={hoje} valor={desde} aoMudar={setDesde} dica="O que aconteceu antes deste dia não mexe no saldo." erro={formulario.erroDe('saldoInicialData')} />
          </>
        )}
      </Formulario>
    </Folha>
  );
}
