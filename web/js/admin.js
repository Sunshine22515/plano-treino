// Aba Admin: planilhas dos usuários, catálogo de exercícios e exclusão de contas.

// --- Painel de admin ---

function buscarAlvo() {
  return usuariosAdmin.find(pessoa => pessoa.user_id === alvoId) ?? null;
}

function criarCamposAdmin(item) {
  const numeros = document.createElement('div');
  numeros.className = 'item-numeros';

  const nome = { exercicio: nomeExercicio(item.exercicio) };
  const series = criarEntrada(item.series, 'numeric', t('Séries de {exercicio}', nome));
  const repeticoes = criarEntrada(item.repeticoes, 'text', t('Faixa de repetições de {exercicio}', nome));
  repeticoes.placeholder = '6-8';
  const rir = criarEntrada(item.rir, 'text', t('RIR por série de {exercicio}', nome));
  rir.placeholder = '0-1-1';
  const descanso = criarEntrada(formatarTempo(item.descanso), 'text', t('Descanso entre os sets de {exercicio}', nome));
  descanso.placeholder = '1:30';

  // O descanso aparece como "1:30"; os outros campos, como foram salvos.
  const mostrar = (coluna, valor) => {
    if (coluna === 'descanso') {
      return formatarTempo(valor);
    }
    return valor === null || valor === undefined ? '' : String(valor);
  };

  const salvar = async (coluna, valor, entrada, anterior) => {
    const { error } = await cliente.from(TABELA_PLANO).update({ [coluna]: valor }).eq('id', item.id);
    if (error) {
      entrada.value = mostrar(coluna, anterior);
      mostrarAviso(mensagemDoErro(error));
      return;
    }
    item[coluna] = valor;
    entrada.value = mostrar(coluna, valor);
    mostrarAviso('');
  };

  series.addEventListener('change', () => {
    salvar('series', limitar(series.value, item.series), series, item.series);
  });
  repeticoes.addEventListener('change', () => {
    const valor = repeticoes.value.trim();
    const faixa = valor.match(/^(\d{1,2})-(\d{1,2})$/);
    if (!faixa || Number(faixa[1]) < 1 || Number(faixa[1]) >= Number(faixa[2])) {
      repeticoes.value = item.repeticoes;
      mostrarAviso(t('Use uma faixa de repetições, do menor para o maior, como 6-8.'));
      return;
    }
    salvar('repeticoes', valor, repeticoes, item.repeticoes);
  });
  rir.addEventListener('change', () => {
    const texto = rir.value.trim();
    const valido = /^\d{1,2}(-\d{1,2})*$/.test(texto) && texto.split('-').every(parte => Number(parte) <= 10);
    if (texto !== '' && !valido) {
      rir.value = item.rir === null ? '' : item.rir;
      mostrarAviso(t('Use um RIR de 0 a 10 para cada série, separado por hífen, como 0-1-1. Também pode ficar vazio.'));
      return;
    }
    salvar('rir', texto === '' ? null : texto, rir, item.rir);
  });

  descanso.addEventListener('change', () => {
    const segundos = lerTempo(descanso.value);
    if (segundos === undefined) {
      descanso.value = formatarTempo(item.descanso);
      mostrarAviso(t('Use o descanso em segundos (90) ou em minutos e segundos (1:30), até 15:00. Também pode ficar vazio.'));
      return;
    }
    salvar('descanso', segundos, descanso, item.descanso ?? null);
  });

  numeros.append(
    criarCampo(t('Séries'), series),
    criarCampo(t('Reps'), repeticoes),
    criarCampo(t('RIR'), rir),
    criarCampo(t('Descanso'), descanso)
  );
  return numeros;
}

function desenharPlanilhaAdmin() {
  const alvo = buscarAlvo();
  adminSemana.textContent = alvo ? t('Está na semana {n}.', { n: alvo.semana_atual }) : t('Nenhum usuário encontrado.');
  botaoExcluirConta.hidden = !alvo || alvo.user_id === usuario?.id;

  criarBotoesDias(diasAdmin, diaAdmin, DIAS, dia => {
    diaAdmin = dia;
    desenharPlanilhaAdmin();
    atualizarBotoesCatalogo();
  }, dia => {
    const quantidade = planilhaAlvo.filter(item => item.dia_semana === dia.numero).length;
    return quantidade > 0 ? `${dia.nome} (${quantidade})` : dia.nome;
  });

  const doDia = exerciciosDoDiaAdmin();
  adminPlano.replaceChildren(...doDia.map((item, indice) => {
    const linha = document.createElement('li');
    linha.className = 'item';
    const nome = { exercicio: nomeExercicio(item.exercicio) };

    // Alça para arrastar o exercício e mudar a ordem em que o aluno vê os exercícios do dia.
    linha.dataset.id = String(item.id);
    const alca = document.createElement('button');
    alca.type = 'button';
    alca.className = 'botao-arrastar';
    alca.setAttribute('aria-label', t('Arrastar {exercicio} para mudar a ordem', nome));
    alca.title = t('Arraste para mudar a ordem');
    alca.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.7"/><circle cx="15" cy="6" r="1.7"/><circle cx="9" cy="12" r="1.7"/><circle cx="15" cy="12" r="1.7"/><circle cx="9" cy="18" r="1.7"/><circle cx="15" cy="18" r="1.7"/></svg>';
    ligarArraste(alca, linha, item);
    const remover = document.createElement('button');
    remover.type = 'button';
    remover.textContent = t('Remover');
    remover.setAttribute('aria-label', t('Remover {exercicio} da planilha', nome));
    remover.addEventListener('click', () => alternarExercicio(item.exercicio));

    const acoes = document.createElement('div');
    acoes.className = 'item-acoes';
    // Bi-set: liga este exercício ao de cima, para o aluno fazer os dois em sequência, sem descanso entre eles.
    // Só existe depois da migração 012 (coluna junto_com_anterior).
    if (indice > 0 && 'junto_com_anterior' in item) {
      const biset = document.createElement('label');
      biset.className = 'opcao-biset';
      const caixa = document.createElement('input');
      caixa.type = 'checkbox';
      caixa.checked = Boolean(item.junto_com_anterior);
      caixa.addEventListener('change', () => umaPorVez(async () => {
        const { error } = await cliente.from(TABELA_PLANO).update({ junto_com_anterior: caixa.checked }).eq('id', item.id);
        if (error) {
          caixa.checked = !caixa.checked;
          mostrarAviso(mensagemDoErro(error));
          return;
        }
        item.junto_com_anterior = caixa.checked;
        mostrarAviso('');
        linha.classList.toggle('em-biset', caixa.checked);
      }));
      biset.append(caixa, t('Bi-set com o de cima'));
      acoes.prepend(biset);
      linha.classList.toggle('em-biset', caixa.checked);
    }
    acoes.append(remover);

    const info = criarInfo(buscarExercicio(item.exercicio));
    const sugestao = sugestaoDeProgressao(item, seriesAlvo, alvo?.semana_atual ?? 1);
    if (sugestao) {
      const etiqueta = document.createElement('span');
      etiqueta.className = 'item-sugestao';
      etiqueta.textContent = t('Pronto para subir: de {carga} para {sugerida} kg', {
        carga: formatarCargaCampo(sugestao.carga), sugerida: formatarCargaCampo(sugestao.sugerida)
      });
      info.append(etiqueta);
    }
    // A nota que o aluno deixou neste exercício, para o admin acompanhar mudanças de técnica.
    const notaDoAluno = notasAlvo.find(nota => nota.plano_id === item.id)?.texto;
    if (notaDoAluno) {
      const nota = document.createElement('span');
      nota.className = 'item-nota';
      nota.textContent = t('Nota do aluno: {texto}', { texto: notaDoAluno });
      info.append(nota);
    }

    linha.append(alca, info, criarCamposAdmin(item), acoes);
    return linha;
  }));
  adminVazio.hidden = doDia.length > 0 || !alvo;

  desenharTabelaProgresso(adminProgresso, adminProgressoVazio, seriesAlvo);
  preencherAtalhos();
}

// Os exercícios do dia escolhido, na ordem em que o aluno vê.
function exerciciosDoDiaAdmin() {
  return planilhaAlvo
    .filter(item => item.dia_semana === diaAdmin)
    .sort((a, b) => a.posicao - b.posicao || a.id - b.id);
}

// Salva a ordem nova do dia: a posição de cada exercício vira o lugar dele na lista (0, 1, 2...).
// Só vai ao banco quem mudou de lugar. Se algo falhar, recarrega do banco para a tela não mentir.
function salvarOrdem(ordem, idEmFoco) {
  return umaPorVez(async () => {
    const mudaram = ordem
      .map((outro, posicao) => ({ outro, posicao }))
      .filter(({ outro, posicao }) => outro.posicao !== posicao);
    if (mudaram.length > 0) {
      const respostas = await Promise.all(mudaram.map(({ outro, posicao }) =>
        cliente.from(TABELA_PLANO).update({ posicao }).eq('id', outro.id)
      ));
      const erro = respostas.find(resposta => resposta.error)?.error;
      if (erro) {
        mostrarAviso(mensagemDoErro(erro));
        await carregarAlvo(alvoId);
        return;
      }
      mudaram.forEach(({ outro, posicao }) => {
        outro.posicao = posicao;
      });
      mostrarAviso('');
    }
    desenharPlanilhaAdmin();
    // O foco volta para a alça do exercício que mudou de lugar.
    adminPlano.querySelector(`[data-id="${idEmFoco}"] .botao-arrastar`)?.focus();
  });
}

// Arrastar e soltar: segura a alça (dedo ou mouse), leva o exercício até o lugar e solta.
// Pelo teclado, a alça também aceita as setas para cima e para baixo.
function ligarArraste(alca, linha, item) {
  alca.addEventListener('keydown', evento => {
    const direcao = evento.key === 'ArrowUp' ? -1 : evento.key === 'ArrowDown' ? 1 : 0;
    if (!direcao) {
      return;
    }
    evento.preventDefault();
    const ordem = exerciciosDoDiaAdmin();
    const de = ordem.findIndex(outro => outro.id === item.id);
    const para = de + direcao;
    if (para < 0 || para >= ordem.length) {
      return;
    }
    [ordem[de], ordem[para]] = [ordem[para], ordem[de]];
    salvarOrdem(ordem, item.id);
  });

  alca.addEventListener('pointerdown', evento => {
    if (evento.button !== 0 || ocupado) {
      return;
    }
    evento.preventDefault();
    alca.setPointerCapture(evento.pointerId);
    linha.classList.add('arrastando');
    adminPlano.classList.add('reordenando');
    let ultimoY = evento.clientY;
    let rolagem = 0;

    // Perto da borda da tela, a página rola sozinha para dar para levar o exercício longe.
    const rolar = () => {
      const borda = 70;
      const velocidade = ultimoY < borda ? -8 : ultimoY > window.innerHeight - borda ? 8 : 0;
      if (velocidade) {
        window.scrollBy(0, velocidade);
        reposicionar();
      }
      rolagem = requestAnimationFrame(rolar);
    };

    // Os vizinhos pulam para o outro lado da linha arrastada quando o dedo passa do meio deles.
    // A linha arrastada nunca sai da página: se saísse, o navegador soltaria o dedo no meio do arraste.
    const meio = outro => {
      const caixa = outro.getBoundingClientRect();
      return caixa.top + caixa.height / 2;
    };
    const reposicionar = () => {
      let anterior = linha.previousElementSibling;
      while (anterior && ultimoY < meio(anterior)) {
        linha.after(anterior);
        anterior = linha.previousElementSibling;
      }
      let proximo = linha.nextElementSibling;
      while (proximo && ultimoY > meio(proximo)) {
        linha.before(proximo);
        proximo = linha.nextElementSibling;
      }
    };

    const mover = movimento => {
      ultimoY = movimento.clientY;
      reposicionar();
    };

    const soltar = () => {
      cancelAnimationFrame(rolagem);
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
      window.removeEventListener('pointercancel', soltar);
      linha.classList.remove('arrastando');
      adminPlano.classList.remove('reordenando');
      // A ordem nova é a ordem em que as linhas ficaram na tela.
      const porId = new Map(exerciciosDoDiaAdmin().map(outro => [String(outro.id), outro]));
      const ordem = [...adminPlano.children].map(outro => porId.get(outro.dataset.id)).filter(Boolean);
      salvarOrdem(ordem, item.id);
    };

    // Os eventos são ouvidos na janela toda, para o arraste não se perder se o dedo sair da alça.
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', soltar);
    rolagem = requestAnimationFrame(rolar);
  });
}
function estaNoDia(nome) {
  return planilhaAlvo.some(item => item.dia_semana === diaAdmin && item.exercicio === nome);
}

function atualizarBotao(botao, nome) {
  const noDia = estaNoDia(nome);
  botao.textContent = noDia ? t('Remover') : t('Adicionar');
  botao.setAttribute('aria-pressed', String(noDia));
  botao.disabled = !alvoId;
}

function atualizarBotoesCatalogo() {
  // Atualiza os botões no lugar, para o foco do teclado não se perder.
  catalogo.querySelectorAll('.adicionar').forEach(botao => atualizarBotao(botao, botao.dataset.nome));
}

function desenharCatalogo() {
  const termo = normalizar(busca.value);
  // A busca acha o exercício pelo nome em português e também pelo nome em inglês.
  const visiveis = todosExercicios().filter(exercicio =>
    (grupoAtivo === TODOS || exercicio.grupos.includes(grupoAtivo)) &&
    (normalizar(exercicio.nome).includes(termo) || normalizar(nomeExercicio(exercicio.nome)).includes(termo))
  );

  catalogo.replaceChildren(...visiveis.map(exercicio => {
    const linha = document.createElement('li');
    linha.className = 'item';

    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'adicionar';
    botao.dataset.nome = exercicio.nome;
    botao.setAttribute('aria-label', nomeExercicio(exercicio.nome));
    atualizarBotao(botao, exercicio.nome);
    botao.addEventListener('click', () => alternarExercicio(exercicio.nome));

    const info = criarInfo(exercicio);
    if (!exercicio.personalizado) {
      linha.append(info, botao);
      return linha;
    }

    info.querySelector('.item-grupo').textContent = t('{grupo} · cadastrado', { grupo: t(exercicio.grupo) });
    const excluir = document.createElement('button');
    excluir.type = 'button';
    excluir.className = 'botao-discreto';
    excluir.textContent = t('Tirar da lista');
    excluir.setAttribute('aria-label', t('Tirar {exercicio} da lista', { exercicio: exercicio.nome }));
    excluir.addEventListener('click', () => excluirPersonalizado(exercicio.nome));

    const acoes = document.createElement('div');
    acoes.className = 'item-acoes';
    acoes.append(excluir, botao);
    linha.append(info, acoes);
    return linha;
  }));

  catalogoVazio.hidden = visiveis.length > 0;
  totalCatalogo.textContent = quantosExercicios(visiveis.length);
}

function alternarExercicio(nome) {
  return umaPorVez(async () => {
    let mensagem = '';
    const existente = planilhaAlvo.find(item => item.dia_semana === diaAdmin && item.exercicio === nome);
    if (existente) {
      const { error } = await cliente.from(TABELA_PLANO).delete().eq('id', existente.id);
      if (error) {
        mostrarAviso(mensagemDoErro(error));
        return;
      }
      planilhaAlvo = planilhaAlvo.filter(item => item.id !== existente.id);
      // O banco guarda a configuração ao apagar a linha; aqui a cópia local acompanha, sem recarregar.
      const { series, repeticoes, rir, descanso } = existente;
      configuracoesAlvo = [
        ...configuracoesAlvo.filter(config => config.exercicio !== nome),
        { exercicio: nome, series, repeticoes, rir, descanso }
      ];
      mensagem = '';
    } else {
      const posicao = planilhaAlvo
        .filter(item => item.dia_semana === diaAdmin)
        .reduce((maior, item) => Math.max(maior, item.posicao + 1), 0);
      // Se esse exercício já esteve na planilha do aluno, volta como estava montado.
      // Senão, entra com os padrões que o admin escolhe nas Configurações.
      const guardada = configuracoesAlvo.find(config => config.exercicio === nome);
      const montagem = guardada
        ? { series: guardada.series, repeticoes: guardada.repeticoes, rir: guardada.rir, descanso: guardada.descanso }
        : { series: lerPreferencia('seriesPadrao'), repeticoes: lerPreferencia('repeticoesPadrao') };
      const { data, error } = await cliente
        .from(TABELA_PLANO)
        .insert({ user_id: alvoId, dia_semana: diaAdmin, exercicio: nome, ...montagem, posicao })
        .select()
        .single();
      if (error) {
        mostrarAviso(mensagemDoErro(error));
        return;
      }
      planilhaAlvo = [...planilhaAlvo, data];
      mensagem = guardada
        ? t('"{exercicio}" voltou como estava: séries, reps, RIR e descanso de antes.', { exercicio: nomeExercicio(nome) })
        : '';
    }
    mostrarAviso(mensagem);
    desenharPlanilhaAdmin();
    atualizarBotoesCatalogo();
  });
}

function desenharGrupos() {
  grupos.replaceChildren(...[TODOS, ...Object.keys(CATALOGO)].map(nome => {
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'grupo';
    botao.textContent = t(nome);
    botao.setAttribute('aria-pressed', String(nome === grupoAtivo));
    botao.addEventListener('click', () => {
      grupoAtivo = nome;
      grupos.querySelectorAll('.grupo').forEach(outro => {
        outro.setAttribute('aria-pressed', String(outro === botao));
      });
      desenharCatalogo();
    });
    return botao;
  }));
}

async function carregarAlvo(id) {
  alvoId = id;
  const [plano, historico, notasDoAluno, configuracoes] = await Promise.all([
    cliente.from(TABELA_PLANO).select('*').eq('user_id', id).order('posicao'),
    cliente.from(TABELA_SERIES).select('*').eq('user_id', id),
    cliente.from(TABELA_NOTAS).select('*').eq('user_id', id),
    cliente.from(TABELA_CONFIGURACOES).select('*').eq('user_id', id)
  ]);
  // O admin pode ter escolhido outro usuário enquanto os dados vinham do servidor.
  if (alvoId !== id) {
    return;
  }
  const erro = plano.error || historico.error;
  if (erro) {
    planilhaAlvo = [];
    seriesAlvo = [];
    mostrarAviso(mensagemDoErro(erro));
  } else {
    planilhaAlvo = plano.data;
    seriesAlvo = historico.data;
  }
  // As notas são só para o admin ler; se não carregarem, a planilha abre do mesmo jeito.
  notasAlvo = notasDoAluno.error ? [] : notasDoAluno.data;
  // Sem a tabela (migração 011 ainda não rodada), os exercícios voltam com o padrão, como antes.
  configuracoesAlvo = configuracoes.error ? [] : configuracoes.data;
  desenharPlanilhaAdmin();
  atualizarBotoesCatalogo();
}

async function carregarPersonalizados() {
  const { data, error } = await cliente.from(TABELA_PERSONALIZADOS).select('id, nome, grupo').order('nome');
  if (error) {
    mostrarAviso(mensagemDoErro(error));
    return;
  }
  exerciciosPersonalizados = data;
  desenharCatalogo();
}

function excluirPersonalizado(nome) {
  return umaPorVez(async () => {
    const exercicio = exerciciosPersonalizados.find(item => item.nome === nome);
    // As planilhas guardam o nome, então quem já tem o exercício continua com ele.
    const pergunta = t('Tirar "{exercicio}" da lista? Quem já tem esse exercício na planilha continua com ele.', { exercicio: nome });
    if (!exercicio || !confirm(pergunta)) {
      return;
    }
    const { error } = await cliente.from(TABELA_PERSONALIZADOS).delete().eq('id', exercicio.id);
    if (error) {
      mostrarAviso(mensagemDoErro(error));
      return;
    }
    exerciciosPersonalizados = exerciciosPersonalizados.filter(item => item.id !== exercicio.id);
    desenharCatalogo();
    mostrarAviso(t('"{exercicio}" saiu da lista.', { exercicio: nome }));
  });
}

function preencherGruposDoCadastro() {
  novoExercicioGrupo.replaceChildren(...Object.keys(CATALOGO).map(grupo => {
    const opcao = document.createElement('option');
    opcao.value = grupo;
    opcao.textContent = t(grupo);
    return opcao;
  }));
}

async function carregarAdmin() {
  await Promise.all([carregarPersonalizados(), carregarModelos()]);
  const { data, error } = await cliente.rpc('listar_usuarios');
  if (error) {
    mostrarAviso(mensagemDoErro(error));
    return;
  }
  usuariosAdmin = data;
  carregarPainelAlunos();
  const manterAlvo = usuariosAdmin.some(pessoa => pessoa.user_id === alvoId);
  adminUsuario.replaceChildren(...usuariosAdmin.map(pessoa => {
    const opcao = document.createElement('option');
    opcao.value = pessoa.user_id;
    opcao.textContent = pessoa.user_id === usuario.id ? t('{nome} (você)', { nome: pessoa.usuario }) : pessoa.usuario;
    return opcao;
  }));
  const proximo = manterAlvo ? alvoId : usuariosAdmin[0]?.user_id ?? null;
  if (proximo) {
    adminUsuario.value = proximo;
    await carregarAlvo(proximo);
  } else {
    alvoId = null;
    planilhaAlvo = [];
    seriesAlvo = [];
    desenharPlanilhaAdmin();
    atualizarBotoesCatalogo();
  }
}

adminUsuario.addEventListener('change', () => {
  mostrarAviso('');
  carregarAlvo(adminUsuario.value).catch(erro => mostrarAviso(mensagemDoErro(erro)));
});

botaoExcluirConta.addEventListener('click', () => umaPorVez(async () => {
  const alvo = buscarAlvo();
  const pergunta = alvo && t('Excluir a conta de {nome}, com a planilha e todo o progresso? Isso não pode ser desfeito.', { nome: alvo.usuario });
  if (!alvo || !confirm(pergunta)) {
    return;
  }
  const { error } = await cliente.rpc('admin_excluir_conta', { alvo: alvo.user_id });
  if (error) {
    mostrarAviso(mensagemDoErro(error));
    return;
  }
  alvoId = null;
  await carregarAdmin();
  mostrarAviso(t('A conta de {nome} foi excluída.', { nome: alvo.usuario }));
}));

busca.addEventListener('input', desenharCatalogo);

aoEnviar(formNovoExercicio, async () => {
  // Espaços repetidos viram um só, para "Remada  baixa" não virar um exercício diferente.
  const nome = novoExercicioNome.value.trim().replace(/\s+/g, ' ');
  if (nome.length < 2) {
    mostrarAviso(t('Digite o nome do exercício, com pelo menos 2 letras.'));
    return;
  }
  if (todosExercicios().some(exercicio => normalizar(exercicio.nome) === normalizar(nome))) {
    mostrarAviso(t('Esse exercício já está na lista.'));
    return;
  }

  const { data, error } = await cliente
    .from(TABELA_PERSONALIZADOS)
    .insert({ nome, grupo: novoExercicioGrupo.value })
    .select('id, nome, grupo')
    .single();
  if (error) {
    mostrarAviso(mensagemDoErro(error));
    return;
  }

  exerciciosPersonalizados = [...exerciciosPersonalizados, data].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  formNovoExercicio.reset();
  busca.value = nome;
  grupoAtivo = TODOS;
  desenharGrupos();
  desenharCatalogo();
  mostrarAviso(t('"{exercicio}" foi cadastrado e já está na lista.', { exercicio: nome }));
});

preencherGruposDoCadastro();
