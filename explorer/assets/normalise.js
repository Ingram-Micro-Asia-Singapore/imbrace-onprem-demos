/*
 * Turns one recorded (or live) assistant run, as an event list, into the steps the explorer plays.
 * Event format: docubrain-emberlime/portal/trace.js (sent, stream_start, model_step, text, tool_call, tool_result,
 * guardrail, metrics, masking | not_reported, answer, done; t = seconds since sent).
 * Shared: explorer/build-offline.mjs runs it in Node for the recordings; the page runs it for live answers.
 */
(function () {
  let BOARDS = {};
  const boardName = (id) => (id && BOARDS[id]) || null;
  const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
  const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);
  function sumCounts(calls, key) {
    const o = {};
    for (const c of calls || []) for (const [k, n] of Object.entries(c[key] || {})) o[k] = (o[k] || 0) + n;
    return o;
  }
  function normaliseChat(co, slug, r) {
    const ev = r.events || [];
    const sent = ev.find((e) => e.type === 'sent') || {};
    const agent = sent.agent || {};
    const answerText = ev.filter((e) => e.type === 'text').map((e) => e.d).join('');
    const guard = ev.find((e) => e.type === 'guardrail');
    const ans = ev.find((e) => e.type === 'answer') || {};
    const done = ev.find((e) => e.type === 'done');
    const metrics = ev.find((e) => e.type === 'metrics');
    const masking = ev.find((e) => e.type === 'masking');
    const blocked = !!(ans.blocked || guard?.verdict === 'blocked' || r.blocked);
    const total = done?.t ?? ans.t ?? r.seconds ?? null;
    const start = ev.find((e) => e.type === 'stream_start');
    const notRep = ev.filter((e) => e.type === 'not_reported').map((e) => `${e.step}: ${e.why}`);
    const retrieved = [...new Set(ev.filter((e) => e.type === 'tool_result').flatMap((e) => e.sources || []))];
    const cites = (ans.citations || []).map((c) => (typeof c === 'string' ? c : c.file || c.name)).filter(Boolean);
    const sources = cites.length ? cites : (r.sources || []);
    const steps = [];
    const src = r.src;
    const agentCfg = [agent.name, agent.model && `model ${agent.model}`, agent.provider && `provider ${agent.provider}`, agent.temperature != null && `temperature ${agent.temperature}`, agent.streaming != null && `streaming ${agent.streaming}`, agent.guardrail != null && `guardrail ${agent.guardrail ? 'on' : 'off'}`].filter(Boolean);
  
    steps.push({ key: 'ask', node: 'staff', path: ['staff'], label: 'Your question', seconds: null, at: 0,
      simple: `A member of staff asks on the staff site: “${r.question}”.`,
      tech: { input: sent.question || r.sent || r.question, config: agentCfg, note: r.context ? `Sent with the context of ${r.context.kind} ${r.context.ref || r.context.number || ''}` : null } });
  
    const guardSecs = start ? start.t : null;
    if (blocked) {
      steps.push({ key: 'guard', node: 'guard', path: ['staff', 'guard'], label: 'Safety check: blocked', seconds: total, secondsNote: 'question sent to refusal shown, end to end',
        simple: 'Llama Guard 3, running on the box, judged the question unsafe. The assistant never ran and the model never saw the question.',
        tech: { output: answerText.trim() || 'I’m sorry, your request is not allowed.', config: ['Guardrail “Content safety (Llama Guard 3)”, model llama-guard3:8b on Ollama, on the box', 'Input only: one check per question', guard?.basis ? `Verdict basis: ${guard.basis}` : null].filter(Boolean), note: 'The guardrail’s own time is not reported separately.' } });
      steps.push({ key: 'answer', node: 'staff', path: ['guard', 'staff'], label: 'Refusal shown', seconds: null, at: total,
        simple: 'Staff see a one-line refusal. Nothing else happens.',
        tech: { output: answerText.trim(), note: metrics ? `iMBrace metrics: total ${metrics.total_ms} ms` : null } });
      return chatRecord(co, slug, r, { blocked, total, answerText, steps, sources: [], retrieved: [], notRep });
    }
    steps.push({ key: 'guard', node: 'guard', path: ['staff', 'guard', 'agent'], label: 'Safety check: passed', seconds: guardSecs, secondsNote: guardSecs != null ? 'until the answer stream started; the Llama Guard check is inside this, its own time is not reported' : 'not reported in this recording',
      simple: 'Llama Guard 3 checks the question first. It passed, so the assistant goes ahead.',
      tech: { config: ['Guardrail “Content safety (Llama Guard 3)”, llama-guard3:8b on Ollama, on the box', guard?.basis ? `Verdict basis: ${guard.basis}` : null].filter(Boolean) } });
  
    // tool calls, with the model's thinking between them
    const calls = ev.filter((e) => e.type === 'tool_call');
    let prevT = start ? start.t : null;
    let firstModel = true;
    for (const c of calls) {
      const res = ev.find((e) => e.type === 'tool_result' && c.id && e.id === c.id);
      if (c.t != null && prevT != null && c.t - prevT > 0.3) {
        steps.push({ key: 'think', node: 'llm', path: ['agent', 'mask', 'llm'], label: firstModel ? 'Assistant plans the lookup' : 'Assistant reads the results', seconds: r2(c.t - prevT),
          simple: firstModel ? 'The assistant sends the question to the language model on the box (through the masking proxy), which decides where to look.' : 'The model reads what came back and decides what to look up next.',
          tech: { config: [agent.model && `vLLM ${agent.model}`, agent.provider && `via provider “${agent.provider}”`].filter(Boolean) } });
        firstModel = false;
      }
      steps.push(toolStep(c, res, co));
      if (res?.t != null) prevT = res.t; else if (c.t != null) prevT = c.t;
    }
    const ansT = ans.t ?? total;
    const mIn = sumCounts(masking?.calls, 'input_masked'), mOut = sumCounts(masking?.calls, 'output_masked');
    const fmt = (o) => Object.keys(o).length ? Object.entries(o).map(([k, n]) => `${k} ×${n}`).join(', ') : 'nothing';
    steps.push({ key: 'write', node: 'llm', path: ['agent', 'mask', 'llm'], label: 'Writes the answer', seconds: prevT != null && ansT != null ? r2(ansT - prevT) : null,
      secondsNote: prevT == null ? 'step timings not in this recording' : null,
      simple: 'The model writes the answer from what it found. Personal data is masked on the way in and on the way out.',
      tech: {
        config: [agent.model && `vLLM ${agent.model}`, agent.provider && `provider “${agent.provider}”`].filter(Boolean),
        output: masking ? `Masking proxy: ${masking.calls.length} model call(s); masked going in: ${fmt(mIn)}; coming out: ${fmt(mOut)}` : null,
        timings: metrics ? [`first answer text after ${r1(metrics.ttft_ms / 1000)} s`, `whole answer ${r1(metrics.total_ms / 1000)} s`, ...(metrics.tools || []).map((t) => `${t.tool} ${r1(t.ms / 1000)} s`)] : null,
        note: notRep.join(' · ') || null } });
    steps.push({ key: 'answer', node: 'staff', path: ['llm', 'mask', 'agent', 'staff'], label: 'Answer + sources', seconds: null, at: total,
      simple: sources.length ? `The answer comes back with its sources: ${sources.slice(0, 3).join(', ')}${sources.length > 3 ? '…' : ''}.` : 'The answer comes back to the staff site.',
      tech: { output: answerText.slice(0, 400) + (answerText.length > 400 ? '…' : ''), ids: sources.length ? ['Sources: ' + sources.join(', ')] : null } });
    return chatRecord(co, slug, r, { blocked, total, answerText, steps, sources, retrieved, notRep });
  }
  function toolStep(c, res, co) {
    const inp = c.input || {};
    const secs = res?.t != null && c.t != null ? r2(res.t - c.t) : null;
    const bn = boardName(inp.board_id);
    if (c.tool === 'RAGknowledge') {
      return { key: 'tool', node: 'knowledge', path: ['agent', 'knowledge'], label: 'Searches the contracts', seconds: secs,
        simple: `The assistant searches the contracts folder in the Knowledge Hub${inp.tool_title ? `: “${inp.tool_title}”` : ''}.`,
        tech: { input: inp.vector_search_query ? `vector: ${inp.vector_search_query}${inp.full_text_search_query ? ` · full text: ${inp.full_text_search_query}` : ''}` : null, output: res?.sources?.length ? 'Passages from: ' + res.sources.join(', ') : null, ids: [`tool RAGknowledge`, ...(inp.folder_ids || []).map((f) => `folder ${f}`)] } };
    }
    if (c.tool === 'get_board_rdf') {
      return { key: 'tool', node: 'dataiq', path: ['agent', 'dataiq'], label: `Reads the ${bn || 'board'} layout`, seconds: secs,
        simple: `The assistant looks up which columns the ${bn || 'DataIQ'} board has, so it can query it.`,
        tech: { input: inp.board_id ? `board ${inp.board_id}${bn ? ` (${bn})` : ''}` : null, output: res?.chars ? `${res.chars} characters of board description` : null, ids: ['tool get_board_rdf'] } };
    }
    if (c.tool === 'query_board_data') {
      return { key: 'tool', node: 'dataiq', path: ['agent', 'dataiq'], label: `Queries ${bn || 'a DataIQ board'}`, seconds: secs,
        simple: `The assistant queries the ${bn || 'DataIQ'} board for the exact rows, instead of guessing numbers.`,
        tech: { input: inp.query ? inp.query.slice(0, 600) : null, output: res?.chars ? `${res.chars} characters of rows` : null, ids: ['tool query_board_data (SPARQL)', inp.board_id && `board ${inp.board_id}`].filter(Boolean) } };
    }
    return { key: 'tool', node: /board|query/.test(c.tool) ? 'dataiq' : 'agent', path: ['agent'], label: `Uses ${c.tool}`, seconds: secs,
      simple: `The assistant uses the tool ${c.tool}.`, tech: { input: inp && Object.keys(inp).length ? JSON.stringify(inp).slice(0, 400) : null, ids: [`tool ${c.tool}`] } };
  }
  function chatRecord(co, slug, r, x) {
    return {
      id: slug, question: r.question, sent: r.sent || r.question, group: r.group || null, context: r.context || null,
      recorded_at: r.recorded_at || null, blocked: x.blocked, seconds: r2(x.total), answer: x.answerText.trim(),
      sources: x.sources, retrieved: x.retrieved, summaryOnly: !!r.summary_only, src: r.src, steps: x.steps,
      question_masked: !!r.question_masked,
    };
  }
  
  window.EXPNorm = {
    r1, r2,
    chat(co, slug, r, boards) { BOARDS = boards || {}; return normaliseChat(co, slug, r); },
  };
})();
