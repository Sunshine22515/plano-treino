// Admin: atalhos para montar planilhas rápido (copiar um dia, copiar de outro aluno, modelos)
// e o painel "Seus alunos" (quem treinou, quem está parado, quem bateu recorde).

// --- Copiar e modelos ---

const DIA_EM_MS = 24 * 60 * 60 * 1000;

function preencherAtalhos() {
  const opcao = (valor, texto) => {
    const elemento = document.createElement('option');
    elemento.value = String(valor);
    elemento.textContent = texto;
    return elemento;
  };
  copiarDiaDestino.replaceChildren(...DIAS.filter(dia => dia.numero !== diaAdmin).map(dia => opcao(dia.numero, dia.completo)));
  const outros = usuariosAdmin.filter(pessoa => pessoa.user_id !== alvoId);
  copiarDeAluno.replaceChildren(...outros.map(pessoa => opcao(pessoa.user_id, pessoa.usuario)));
  modeloEscolhido.replaceChildren(...modelos.map(modelo => opcao(modelo.id, modelo.nome)));

  const temExercicios = exerciciosDoDiaAdmin().length > 0;
  botaoCopiarDia.disabled = !alvoId || !temExercicios;
  botaoCopiarAluno.disabled = !alvoId || outros.length === 0;
  botaoAplicarModelo.disabled = !alvoId || modelos.length === 0;
  botaoApagarModelo.disabled = modelos.length === 0;
  botaoSalvarModelo.disabled = !alvoId || planilhaAlvo.length === 0;
}

// Os modelos só existem depois da migração 012; sem ela, a lista fica vazia e o resto do Admin funciona.
async function carregarModelos() {
  const { data, error } = await cliente.from(TABELA_MODELOS).select('id, nome, itens').order('nome');
  modelos = error ? [] : data;
}

// Só o que define o exercício na planilha, sem id nem dono: é o que vai para cópias e modelos.
function montagemDoItem(item) {
  const montagem = {
    dia_semana: item.dia_semana,
    exercicio: item.exercicio,
    series: item.series,
    repeticoes: item.repeticoes,
    rir: item.rir ?? null,
    descanso: item.descanso ?? null,
    posicao: item.posicao ?? 0
  };
  if ('junto_com_anterior' in item) {
    montagem.junto_com_anterior = Boolean(item.junto_com_anterior);
  }
  return montagem;
}

// Acrescenta exercícios na planilha do aluno escolhido. O que ele já tem naquele dia fica como está.
async function acrescentarNaPlanilha(itens) {
  const jaTem = item => planilhaAlvo.some(atual => atual.dia_semana === item.dia_semana && atual.exercicio === item.exercicio);
  const novos = itens.filter(item => !jaTem(item));
  const pulados = itens.length - novos.length;
  if (novos.length === 0) {
    return { copiados: 0, pulados };
  }

  // Os novos entram no fim de cada dia, na mesma ordem em que estavam na origem.
  const proxima = {};
  DIAS.forEach(dia => {
    proxima[dia.numero] = planilhaAlvo
      .filter(item => item.dia_semana === dia.numero)
      .reduce((maior, item) => Math.max(maior, item.posicao + 1), 0);
  });
  const comBiset = novos.some(item => 'junto_com_anterior' in item);
  const linhas = [...novos]
    .sort((a, b) => a.dia_semana - b.dia_semana || a.posicao - b.posicao)
    .map(item => {
      const linha = {
        user_id: alvoId,
        dia_semana: item.dia_semana,
        exercicio: item.exercicio,
        series: item.series,
        repeticoes: item.repeticoes,
        rir: item.rir ?? null,
        descanso: item.descanso ?? null,
        posicao: proxima[item.dia_semana]++
      };
      if (comBiset) {
        linha.junto_com_anterior = Boolean(item.junto_com_anterior);
      }
      return linha;
    });

  const { data, error } = await cliente.from(TABELA_PLANO).insert(linhas).select();
  if (error) {
    throw error;
  }
  planilhaAlvo = [...planilhaAlvo, ...data];
  return { copiados: data.length, pulados };
}

function avisarCopia({ copiados, pulados }) {
  const partes = [t('{n} copiados.', { n: quantosExercicios(copiados) })];
  if (pulados > 0) {
    partes.push(t('{n} já estavam na planilha e ficaram como estavam.', { n: quantosExercicios(pulados) }));
  }
  mostrarAviso(partes.join(' '));
  desenharPlanilhaAdmin();
  atualizarBotoesCatalogo();
}

botaoCopiarDia.addEventListener('click', () => umaPorVez(async () => {
  const destino = Number(copiarDiaDestino.value);
  const itens = exerciciosDoDiaAdmin().map(item => ({ ...montagemDoItem(item), dia_semana: destino }));
  const resultado = await acrescentarNaPlanilha(itens);
  diaAdmin = destino;
  avisarCopia(resultado);
}));

botaoCopiarAluno.addEventListener('click', () => umaPorVez(async () => {
  const outro = usuariosAdmin.find(pessoa => pessoa.user_id === copiarDeAluno.value);
  const alvo = buscarAlvo();
  if (!outro || !alvo || !confirm(t('Copiar a planilha de {de} para {para}?', { de: outro.usuario, para: alvo.usuario }))) {
    return;
  }
  const { data, error } = await cliente.from(TABELA_PLANO).select('*').eq('user_id', outro.user_id).order('posicao');
  if (error) {
    throw error;
  }
  avisarCopia(await acrescentarNaPlanilha(data.map(montagemDoItem)));
}));

botaoAplicarModelo.addEventListener('click', () => umaPorVez(async () => {
  const modelo = modelos.find(item => String(item.id) === modeloEscolhido.value);
  const alvo = buscarAlvo();
  if (!modelo || !alvo || !confirm(t('Aplicar o modelo "{modelo}" na planilha de {para}?', { modelo: modelo.nome, para: alvo.usuario }))) {
    return;
  }
  avisarCopia(await acrescentarNaPlanilha(modelo.itens));
}));

botaoSalvarModelo.addEventListener('click', () => umaPorVez(async () => {
  const nome = nomeModelo.value.trim().replace(/\s+/g, ' ');
  if (nome.length < 2) {
    mostrarAviso(t('Dê um nome ao modelo, com pelo menos 2 letras.'));
    return;
  }
  const itens = [...planilhaAlvo]
    .sort((a, b) => a.dia_semana - b.dia_semana || a.posicao - b.posicao)
    .map(montagemDoItem);
  const { data, error } = await cliente.from(TABELA_MODELOS).insert({ nome, itens }).select('id, nome, itens').single();
  if (error) {
    // 23505: já existe um modelo com esse nome.
    mostrarAviso(error.code === '23505' ? t('Já existe um modelo com esse nome.') : mensagemDoErro(error));
    return;
  }
  modelos = [...modelos, data].sort((a, b) => a.nome.localeCompare(b.nome, LOCALIDADE));
  nomeModelo.value = '';
  preencherAtalhos();
  modeloEscolhido.value = String(data.id);
  mostrarAviso(t('Modelo "{modelo}" salvo com {n}.', { modelo: nome, n: quantosExercicios(itens.length) }));
}));

botaoApagarModelo.addEventListener('click', () => umaPorVez(async () => {
  const modelo = modelos.find(item => String(item.id) === modeloEscolhido.value);
  if (!modelo || !confirm(t('Apagar o modelo "{modelo}"? As planilhas que já usaram o modelo não mudam.', { modelo: modelo.nome }))) {
    return;
  }
  const { error } = await cliente.from(TABELA_MODELOS).delete().eq('id', modelo.id);
  if (error) {
    throw error;
  }
  modelos = modelos.filter(item => item.id !== modelo.id);
  preencherAtalhos();
  mostrarAviso(t('Modelo "{modelo}" apagado.', { modelo: modelo.nome }));
}));

// --- Painel dos alunos ---

// Quantos exercícios bateram recorde na semana atual do aluno (maior carga que em qualquer semana antes).
function recordesDaSemana(daPessoa, semana) {
  const porExercicio = new Map();
  daPessoa.filter(serie => serie.carga !== null).forEach(serie => {
    const marcas = porExercicio.get(serie.exercicio) ?? { antes: null, agora: null };
    const carga = Number(serie.carga);
    if (serie.semana < semana) {
      marcas.antes = Math.max(marcas.antes ?? 0, carga);
    } else if (serie.semana === semana) {
      marcas.agora = Math.max(marcas.agora ?? 0, carga);
    }
    porExercicio.set(serie.exercicio, marcas);
  });
  return [...porExercicio.values()].filter(({ antes, agora }) => antes !== null && agora !== null && agora > antes).length;
}

function situacaoDoAluno(pessoa) {
  const daPessoa = seriesDeTodos.filter(serie => serie.user_id === pessoa.user_id);
  const ultima = daPessoa.reduce((maior, serie) => Math.max(maior, Date.parse(serie.atualizado_em) || 0), 0);
  if (!ultima) {
    return { texto: t('Ainda não anotou nenhum treino'), parado: true, recordes: 0, dias: Infinity };
  }
  const dias = Math.floor((Date.now() - ultima) / DIA_EM_MS);
  const texto = dias === 0 ? t('Treinou hoje')
    : dias === 1 ? t('Treinou ontem')
    : dias < 7 ? t('Treinou há {n} dias', { n: dias })
    : t('Parado há {n} dias', { n: dias });
  return { texto, parado: dias >= 7, recordes: recordesDaSemana(daPessoa, pessoa.semana_atual), dias };
}

function desenharPainelAlunos() {
  const alunos = usuariosAdmin.map(pessoa => ({ pessoa, ...situacaoDoAluno(pessoa) }))
    // Quem está parado há mais tempo aparece primeiro, porque é quem precisa de atenção.
    .sort((a, b) => Number(b.parado) - Number(a.parado) || b.dias - a.dias);
  const parados = alunos.filter(aluno => aluno.parado).length;
  resumoAlunos.textContent = parados > 0
    ? t('{n} parados', { n: parados })
    : t('Todos treinando');

  listaAlunos.replaceChildren(...alunos.map(({ pessoa, texto, parado, recordes }) => {
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'aluno-botao';
    botao.classList.toggle('parado', parado);
    botao.classList.toggle('escolhido', pessoa.user_id === alvoId);
    botao.addEventListener('click', () => umaPorVez(async () => {
      adminUsuario.value = pessoa.user_id;
      await carregarAlvo(pessoa.user_id);
      desenharPainelAlunos();
      document.getElementById('titulo-admin').scrollIntoView({ block: 'start' });
    }));

    const nome = document.createElement('span');
    nome.className = 'aluno-nome';
    nome.textContent = pessoa.usuario;
    const semana = document.createElement('span');
    semana.className = 'aluno-detalhe';
    semana.textContent = `${t('Semana {n}', { n: pessoa.semana_atual })}, ${texto.charAt(0).toLowerCase()}${texto.slice(1)}`;
    nome.append(semana);
    botao.append(nome);
    if (recordes > 0) {
      const etiqueta = document.createElement('span');
      etiqueta.className = 'aluno-recordes';
      etiqueta.textContent = recordes === 1 ? t('1 recorde') : t('{n} recordes', { n: recordes });
      botao.append(etiqueta);
    }
    const linha = document.createElement('li');
    linha.append(botao);
    return linha;
  }));
}

// Carrega os sets de todos os alunos de uma vez (o admin pode ler todos).
async function carregarPainelAlunos() {
  const { data, error } = await cliente
    .from(TABELA_SERIES)
    .select('user_id, semana, exercicio, carga, repeticoes, atualizado_em');
  seriesDeTodos = error ? [] : data;
  desenharPainelAlunos();
}

adminUsuario.addEventListener('change', () => {
  // O painel marca o aluno escolhido também quando ele é trocado pela lista de cima.
  setTimeout(desenharPainelAlunos);
});
