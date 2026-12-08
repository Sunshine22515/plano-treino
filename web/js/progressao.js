// Recordes pessoais e sugestão de subir a carga. Usado no Treino (aluno), no Perfil e no Admin.

// O maior peso já anotado num exercício, com a semana em que aconteceu. "ignorar" tira um set da conta.
function maiorCarga(exercicio, ignorar = null, lista = series) {
  let recorde = null;
  lista.forEach(serie => {
    if (serie.exercicio !== exercicio || serie.carga === null || serie.carga === undefined) {
      return;
    }
    if (ignorar && chaveDaSerie(serie) === ignorar) {
      return;
    }
    const carga = Number(serie.carga);
    if (!recorde || carga > recorde.carga) {
      recorde = { carga, semana: serie.semana };
    }
  });
  return recorde;
}

// "Novo recorde" só quando já existia uma marca e ela foi superada; o primeiro registro não conta.
function avisoDeRecorde(item, salvo, antes) {
  if (salvo.carga === null || !antes || Number(salvo.carga) <= antes.carga) {
    return '';
  }
  return t('Novo recorde no {exercicio}: {carga} kg! O anterior era {antes} kg.', {
    exercicio: nomeExercicio(item.exercicio),
    carga: formatarCargaCampo(Number(salvo.carga)),
    antes: formatarCargaCampo(antes.carga)
  });
}

// O topo da faixa de reps: "8-12" vira 12, "10" vira 10.
function topoDaFaixa(repeticoes) {
  const partes = String(repeticoes).split('-').map(Number);
  return partes[partes.length - 1];
}

// Quanto subir: 2,5 kg nos exercícios pesados e 1 kg nos leves (halteres pequenos, cabos).
function proximaCarga(carga) {
  return carga >= 20 ? carga + 2.5 : carga + 1;
}

// Se na última semana registrada antes de "semanaAtual" o aluno fez o topo da faixa em todos os sets,
// sugere subir a carga. Usa os sets do mesmo dia; se não houver, os de qualquer dia daquela semana.
function sugestaoDeProgressao(item, lista, semanaAtual) {
  const anteriores = lista.filter(serie =>
    serie.exercicio === item.exercicio && serie.semana < semanaAtual && serie.carga !== null && serie.repeticoes !== null
  );
  if (anteriores.length === 0) {
    return null;
  }
  const semana = Math.max(...anteriores.map(serie => serie.semana));
  const daSemana = anteriores.filter(serie => serie.semana === semana);
  const doMesmoDia = daSemana.filter(serie => serie.dia_semana === item.dia_semana);
  const sets = doMesmoDia.length > 0 ? doMesmoDia : daSemana;
  const topo = topoDaFaixa(item.repeticoes);
  if (sets.length < item.series || !sets.every(serie => serie.repeticoes >= topo)) {
    return null;
  }
  const carga = Math.max(...sets.map(serie => Number(serie.carga)));
  if (carga <= 0) {
    return null;
  }
  return { semana, topo, carga, sugerida: proximaCarga(carga) };
}
