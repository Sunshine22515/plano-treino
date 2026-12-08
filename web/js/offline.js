// Sem internet: o app abre com a última cópia do treino guardada no celular, e os sets anotados
// ficam numa fila no aparelho até a internet voltar. Tudo é guardado por conta, no localStorage.

function chaveDaCopia(idUsuario) {
  return `plano-treino:copia:${idUsuario}`;
}

function chaveDaFila(idUsuario) {
  return `plano-treino:fila:${idUsuario}`;
}

function lerDoAparelho(chave, padrao) {
  try {
    const salvo = localStorage.getItem(chave);
    return salvo === null ? padrao : JSON.parse(salvo);
  } catch {
    return padrao;
  }
}

function gravarNoAparelho(chave, valor) {
  try {
    localStorage.setItem(chave, JSON.stringify(valor));
  } catch {
    // Sem espaço ou sem armazenamento: o app segue funcionando, só sem a cópia.
  }
}

// Erro de rede (sem sinal, servidor fora do ar, tempo esgotado), e não erro de permissão ou de dado inválido.
function eErroDeRede(erro) {
  if (!navigator.onLine) {
    return true;
  }
  const texto = `${erro?.message ?? ''} ${erro?.name ?? ''}`;
  return /Failed to fetch|NetworkError|Load failed|Network request failed|Tempo esgotado|AuthRetryableFetchError/i.test(texto);
}

// --- Cópia do treino ---

function guardarCopia() {
  if (!usuario || !perfil) {
    return;
  }
  gravarNoAparelho(chaveDaCopia(usuario.id), {
    perfil, planilha, registros, series, notas, guardadoEm: new Date().toISOString()
  });
}

function lerCopia(idUsuario) {
  return lerDoAparelho(chaveDaCopia(idUsuario), null);
}

// --- Fila de sets anotados sem internet ---

function chaveDaSerie(dados) {
  return `${dados.semana}|${dados.dia_semana}|${dados.exercicio}|${dados.serie}`;
}

function lerFila() {
  return usuario ? lerDoAparelho(chaveDaFila(usuario.id), []) : [];
}

// O mesmo set anotado duas vezes sem internet fica só com o valor mais novo.
function colocarNaFila(dados) {
  const fila = lerFila().filter(item => chaveDaSerie(item) !== chaveDaSerie(dados));
  fila.push(dados);
  gravarNoAparelho(chaveDaFila(usuario.id), fila);
  atualizarAvisoDaFila();
}

let enviandoFila = false;

// Manda os sets da fila, um por vez. O que não conseguir enviar continua na fila para a próxima tentativa.
async function enviarFila() {
  if (enviandoFila || !usuario || !navigator.onLine) {
    return;
  }
  const fila = lerFila();
  if (fila.length === 0) {
    return;
  }
  enviandoFila = true;
  const sobraram = [];
  for (const dados of fila) {
    const { data, error } = await cliente
      .from(TABELA_SERIES)
      .upsert(dados, { onConflict: 'user_id,semana,dia_semana,exercicio,serie' })
      .select()
      .single();
    if (error) {
      sobraram.push(dados);
      continue;
    }
    // Troca o registro provisório pelo que o banco devolveu.
    series = [...series.filter(serie => chaveDaSerie(serie) !== chaveDaSerie(data)), data];
  }
  gravarNoAparelho(chaveDaFila(usuario.id), sobraram);
  enviandoFila = false;
  guardarCopia();
  atualizarAvisoDaFila();
  if (sobraram.length < fila.length) {
    desenharProgresso();
    mostrarAviso(sobraram.length === 0 ? t('Os sets anotados sem internet foram enviados.') : '');
  }
}

// Uma faixa discreta no topo do treino enquanto houver sets esperando internet.
function atualizarAvisoDaFila() {
  const quantos = lerFila().length;
  avisoFila.hidden = quantos === 0;
  avisoFila.textContent = quantos === 1
    ? t('1 set anotado sem internet, esperando para enviar.')
    : t('{n} sets anotados sem internet, esperando para enviar.', { n: quantos });
}

window.addEventListener('online', () => {
  enviarFila();
});
