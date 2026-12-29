import { Download, FileDown, KeyRound, Mail, MonitorSmartphone, ShieldCheck, Trash2, Upload, UserRound } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { TEMAS, mudarPerfil, useEsconder, usePessoa } from '../../api/pessoa.ts';
import { useReferencias } from '../../api/referencias.ts';
import type { Pessoa } from '../../contrato/index.ts';
import { VERSAO } from '../../marca.ts';
import { BotaoDeSair } from '../../moldura/BotaoDeSair.tsx';
import { avisar, avisarErro } from '../../ui/Avisos.tsx';
import { Chips, Interruptor, Seletor } from '../../ui/Campos.tsx';
import { EscolhaDaCor } from '../../ui/EscolhaDaCor.tsx';
import { Ladrilho } from '../../ui/Icone.tsx';
import { Cartao, Linha, Lista, Pagina, Pilha } from '../../ui/Pecas.tsx';
import { fusoDoAparelho } from '../../util/tela.ts';
import { Aparelhos } from './Aparelhos.tsx';
import { Instalar } from './Instalar.tsx';
import { BaixarDados, ExcluirConta, RestaurarDados } from './SeusDados.tsx';
import { NovoCodigo, TrocarEmail, TrocarNome, TrocarSenha } from './Voce.tsx';
import './configuracoes.css';

type Janela = 'nome' | 'email' | 'senha' | 'codigo' | 'aparelhos' | 'baixar' | 'restaurar' | 'excluir';

const FUSOS = [
  { valor: 'America/Noronha', rotulo: 'Fernando de Noronha' },
  { valor: 'America/Sao_Paulo', rotulo: 'Brasília' },
  { valor: 'America/Cuiaba', rotulo: 'Cuiabá e Campo Grande' },
  { valor: 'America/Manaus', rotulo: 'Manaus, Porto Velho e Boa Vista' },
  { valor: 'America/Rio_Branco', rotulo: 'Rio Branco' },
];
/** Os do Brasil, o do aparelho e o que já está escolhido. */
function fusos(atual: string) {
  const daqui = fusoDoAparelho();
  const outros = [...new Set([daqui, atual])].filter((f): f is string => f !== undefined && !FUSOS.some((x) => x.valor === f));
  return [...FUSOS, ...outros.map((f) => ({ valor: f, rotulo: f === daqui ? `Deste aparelho (${f})` : f }))];
}

/** Perfil, jeito de contar, segurança e os dados da pessoa. */
export default function Configuracoes() {
  const pessoa = usePessoa();
  const refs = useReferencias();
  const [escondido, trocarEscondido] = useEsconder();
  const [janela, setJanela] = useState<Janela | null>(null);
  const mudar = (m: Parameters<typeof mudarPerfil>[0]) =>
    void mudarPerfil(m)
      .then(() => avisar('Mudança salva.'))
      .catch(avisarErro);
  const contas = refs.contas.filter((c) => !c.arquivada);
  const abre = (qual: Janela) => () => setJanela(qual);
  const fechar = () => setJanela(null);
  return (
    <Pagina titulo="Configurações" larga>
      <div className="ajustes">
        <Pilha folga={4}>
          <Cartao titulo="Você" justo>
            <Lista>
              <Linha inicio={<Ladrilho de={UserRound} />} titulo="Nome" detalhe={pessoa.nome} seta aoTocar={abre('nome')} />
              <Linha inicio={<Ladrilho de={Mail} />} titulo="E-mail" detalhe={pessoa.email} seta aoTocar={abre('email')} />
            </Lista>
          </Cartao>
          <Cartao titulo="Aparência">
            <Pilha folga={4}>
              <Chips rotulo="Tema" opcoes={TEMAS} valor={pessoa.tema} aoMudar={(tema) => void mudarPerfil({ tema }).catch(avisarErro)} />
              <EscolhaDaCor />
              <Interruptor rotulo="Esconder valores" dica="Troca os números por pontinhos em todo o app. É o mesmo olho do Início." ligado={escondido} aoMudar={trocarEscondido} />
            </Pilha>
          </Cartao>
          <Cartao titulo="Como o app conta">
            <Pilha folga={4}>
              <Chips
                rotulo="Compra no cartão entra no gasto"
                opcoes={[
                  { valor: 'compra', rotulo: 'Do mês da compra' },
                  { valor: 'fatura', rotulo: 'Do mês da fatura' },
                ]}
                valor={pessoa.mesDoCartao}
                aoMudar={(mesDoCartao: Pessoa['mesDoCartao']) => mudar({ mesDoCartao })}
                dica={pessoa.mesDoCartao === 'compra' ? 'Comprou em dezembro, conta em dezembro, mesmo que a fatura vença em janeiro.' : 'Comprou em dezembro e a fatura vence em janeiro: conta em janeiro.'}
              />
              {contas.length > 1 && <Seletor rotulo="Conta principal" valor={pessoa.contaPadraoId ?? ''} opcoes={contas.map((c) => ({ valor: c.id, rotulo: c.nome }))} aoMudar={(contaPadraoId) => mudar({ contaPadraoId })} dica="Usada quando você não diz de onde saiu o dinheiro." />}
              <Seletor rotulo="Horário de" valor={pessoa.fuso} opcoes={fusos(pessoa.fuso)} aoMudar={(fuso) => mudar({ fuso })} dica="Define quando o dia vira e quando uma conta atrasa." />
            </Pilha>
          </Cartao>
        </Pilha>
        <Pilha folga={4}>
          <Cartao titulo="Segurança" justo>
            <Lista>
              <Linha inicio={<Ladrilho de={KeyRound} />} titulo="Trocar senha" seta aoTocar={abre('senha')} />
              <Linha inicio={<Ladrilho de={ShieldCheck} />} titulo="Código de recuperação" detalhe="Para entrar se esquecer a senha" seta aoTocar={abre('codigo')} />
              <Linha inicio={<Ladrilho de={MonitorSmartphone} />} titulo="Aparelhos conectados" seta aoTocar={abre('aparelhos')} />
            </Lista>
          </Cartao>
          <Instalar />
          <Cartao titulo="Seus dados" justo>
            <Lista>
              <Linha inicio={<Ladrilho de={FileDown} />} titulo="Exportar para planilha" detalhe="Excel, CSV ou Google" seta para="/exportar" />
              <Linha inicio={<Ladrilho de={Download} />} titulo="Baixar uma cópia de tudo" detalhe="Um arquivo para guardar" seta aoTocar={abre('baixar')} />
              <Linha inicio={<Ladrilho de={Upload} />} titulo="Trazer uma cópia de volta" detalhe="Só numa conta ainda vazia" seta aoTocar={abre('restaurar')} />
              <Linha inicio={<Ladrilho de={Trash2} />} titulo={<span className="numero-saida">Excluir minha conta</span>} seta aoTocar={abre('excluir')} />
            </Lista>
          </Cartao>
          <BotaoDeSair />
          <p className="texto-suave texto-pequeno ajustes-fim">
            <Link to="/privacidade">Privacidade</Link>
            <Link to="/termos">Termos de uso</Link>
            <span>Versão {VERSAO}</span>
          </p>
        </Pilha>
      </div>
      {janela === 'nome' && <TrocarNome aoFechar={fechar} />}
      {janela === 'email' && <TrocarEmail aoFechar={fechar} />}
      {janela === 'senha' && <TrocarSenha aoFechar={fechar} />}
      {janela === 'codigo' && <NovoCodigo aoFechar={fechar} />}
      {janela === 'aparelhos' && <Aparelhos aoFechar={fechar} />}
      {janela === 'baixar' && <BaixarDados aoFechar={fechar} />}
      {janela === 'restaurar' && <RestaurarDados aoFechar={fechar} />}
      {janela === 'excluir' && <ExcluirConta aoFechar={fechar} />}
    </Pagina>
  );
}
