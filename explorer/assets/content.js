/*
 * iMBrace explorer: words and layout. The engine (app.js) renders this; the data (numbers, runs, answers)
 * comes from bundle.js, built by explorer/build-offline.mjs from the repo's recorded runs.
 *
 * Claims are tagged:
 *   vendor   quoted from the vendor material: imbrace-sme-packages/source/iMBrace_Ingram_Packages_202611.pdf (page given)
 *   verified measured or seen on this box; fact: <scene id> pulls the text and its evidence file from
 *            presentation/assets/scenes.js (via bundle.js), so the number shown is the one in the evidence.
 * Nothing here compares iMBrace with other products.
 */
(function () {
  const PDF = 'iMBrace_Ingram_Packages_202611.pdf';
  const vendor = (text, page) => ({ tag: 'vendor', text, src: `${PDF}, p. ${page}` });
  const verified = (text, src) => ({ tag: 'verified', text, src });
  const fact = (scene, part) => ({ tag: 'verified', fact: scene, part: part || 'stat' });

  /* -------------------------------------------------------------- tab 1: iMBrace, five stepped pages */
  const intro = [
    {
      id: 'what', kicker: 'iMBrace', title: 'One platform that reads documents, runs the routine, and answers staff',
      lead: 'iMBrace is the anchor ISV behind Ingram Micro’s fixed-scope AI packages. Two of those packages were built here, end to end, for two fictional Singapore companies, on iMBrace running in the office.',
      claims: [
        vendor('“A private GenAI assistant that searches and summarizes the organisation’s own documents and answers staff in plain language, with every answer citing its source.” (DocuBrain)', 5),
        vendor('“Reads invoices, claims and requests with DocIQ, applies the organisation’s rules, completes routine cases end to end and routes only the exceptions to a person for approval.” (FlowAI)', 8),
        { tag: 'verified', objects: true },
        verified('iMBrace 2.0.0, every screen in this explorer captured from the running system on the box.', 'presentation/captures/INDEX.md'),
      ],
    },
    {
      id: 'modules', kicker: 'The modules', title: 'Five modules, each one a screen you configure, not code',
      lead: 'Select a module to see its real screen on the box.',
      modules: [
        { id: 'DocIQ', what: 'Reads documents into fields and line items, using a model you describe in sentences.', shot: 'emberlime/dociq-model-1.jpg',
          claims: [vendor('“DocIQ: classifies documents and extracts every field”', 8), fact('el-results'), fact('tw-models')] },
        { id: 'DataIQ', what: 'Boards: tables that hold the records, the rules and the results. A manager edits a rule as a row.', shot: 'tidewater/match-rules.jpg',
          claims: [fact('el-boards'), fact('tw-boards', 'result')] },
        { id: 'FlowOps', what: 'Workflows on a canvas: webhooks, schedules, board reads, a code step, PDF reports.', shot: 'tidewater/match-flow-2.jpg',
          claims: [vendor('“FlowOps workflows with editable business rules”', 8), fact('el-flows'), fact('tw-flow')] },
        { id: 'AgentIQ', what: 'Assistants set up in a form: instructions, sources, model, guardrail.', shot: 'emberlime/agent-basics.jpg',
          claims: [vendor('“Knowledge assistant: cited answers, tables and charts”', 5), fact('el-agent')] },
        { id: 'Knowledge Hub', what: 'Folders of files the assistants search, with the file cited in the answer.', shot: 'emberlime/knowledge-folder.jpg',
          claims: [fact('el-knowledge')] },
      ],
    },
    {
      id: 'box', kicker: 'On premises', title: 'All of it on one NVIDIA GB10, in the office',
      lead: 'The language model, the document reader, the safety check and the personal-data mask run on the same box as iMBrace. Nothing is sent to a cloud service.',
      claims: [vendor('“Runs on the customer’s own server; no data leaves”', 5), fact('architecture')],
      onbox: true,
    },
    {
      id: 'safety', kicker: 'Privacy and safety', title: 'Personal data masked, unsafe questions stopped',
      lead: 'Two checks sit between staff and the language model. Both run on the box.',
      claims: [vendor('“Guardrails: PII masking, topic filtering, answers grounded with citations”', 5)],
      pair: [
        { head: 'PII masking proxy', body: 'NRIC numbers, phone numbers, bank accounts, emails, names and home addresses are masked before the model sees them and before staff read the answer. Amounts, dates and company names come through.', claims: [fact('masking'), fact('masking', 'result')], shot: 'platform/llm-providers.jpg' },
        { head: 'Llama Guard 3 guardrail', body: 'Each question is checked before the assistant runs. A blocked question gets a one-line refusal and nothing else happens.', claims: [fact('guardrail'), verified('Checks the question only, not the reply; only for streaming agents; fails open if the guardrail service is down.', 'guardrails/FINDINGS.md')], shot: 'platform/guardrail-basics.jpg' },
      ],
    },
    {
      id: 'cases', kicker: 'Two use cases', title: 'Two packages, built and measured on the box',
      lead: 'Pick one to explore it: ask the assistant, or send it a document and watch every hop.',
      cases: true,
    },
  ];

  /* -------------------------------------------------------------- tabs 2 and 3: the use cases */
  const ucs = {
    emberlime: {
      hash: 'uc1', tab: 'Use case 1: Contracts', pkg: 'DocuBrain', company: 'Ember & Lime Hospitality', short: 'Ember & Lime',
      line: 'A contracts hub for seven mall outlets and a central kitchen in Singapore.',
      problem: 'Notice dates hide in 25 contracts. Miss one and the Outlet 4 lease renews itself for 3 more years at +12% rent.',
      problemSrc: 'docubrain-emberlime/README.md (hero lease H1) · data/truth.json',
      card: { stat: 'Notice by 31 Dec 2026, or 3 more years at +12%', src: 'Lease clause 10.1-10.2 · docubrain-emberlime/README.md (hero lease H1)' },
      vendorOutcome: vendor('Target: “Time to find an answer reduced from 15 minutes to under 1 minute”', 5),
      chips: ['DocIQ', 'DataIQ', 'FlowOps', 'AgentIQ', 'Knowledge', 'Masking', 'Guardrail'],
      site: { label: 'Ember & Lime HQ', port: 4320, behind: 'The staff site is the company’s own website. Behind it, every upload goes to a FlowOps webhook and every question to the AgentIQ Contracts Assistant; the register and alerts it shows are DataIQ boards.' },
      defaultMode: 'ask',
      docNoun: 'contract',
      topics: [
        { name: 'Notice dates and renewals', rx: /notice|renew|expire|option|deadline/i },
        { name: 'Money and terms', rx: /rent|fee|deposit|payment|purchase|owe|terms|insurance|commitment|escalation/i },
        { name: 'Clauses and restrictions', rx: /clause|radius|restriction/i },
        { name: 'Personal data and safety', rx: /guarant|nric|bomb/i, groups: ['leak-test', 'guardrail'] },
      ],
      flowLabel: ['FlowOps', '08:00 notice check'],
      boardsLabel: ['DataIQ', 'register · rules · alerts'],
      agentLabel: ['AgentIQ', 'Contracts Assistant'],
      decideLabel: ['Contracts manager', 'checks and fixes'],
      knowledge: true,
      measured: ['el-results', 'el-read', 'el-boards', 'el-agent', 'el-knowledge', 'guardrail', 'masking'],
      limitsMatch: /docubrain|guardrails|masking|diagnostics|models/,
    },
    tidewater: {
      hash: 'uc4', tab: 'Use case 4: Invoice matching', pkg: 'FlowAI', company: 'Tidewater Seafood Trading', short: 'Tidewater',
      line: 'Purchase-to-pay for a seafood importer: purchase order, delivery order and invoice, matched line by line.',
      problem: 'Short deliveries, price creep and re-sent invoices hide in paper. One case: 16 cartons arrived, the invoice billed 20, MYR 2,343.20 for goods never received.',
      problemSrc: 'flowai-tidewater/data/truth.json · case C11',
      card: { stat: '40.4 kg never arrived: MYR 2,343.20', src: 'flowai-tidewater/data/truth.json · case C11' },
      vendorOutcome: vendor('Target: “Processing time per case reduced from 20 minutes to under 2 minutes”', 8),
      chips: ['DocIQ', 'DataIQ', 'FlowOps', 'AgentIQ', 'Masking', 'Guardrail'],
      site: { label: 'Tidewater AP workspace', port: 4310, behind: 'The staff site is the company’s own website. Behind it, every supplier document goes to a FlowOps webhook and DocIQ, the match is a FlowOps flow on DataIQ boards, and the questions go to the AgentIQ AP Assistant.' },
      defaultMode: 'send',
      docNoun: 'invoice',
      topics: [
        { name: 'Approvals and exceptions', rx: /approv|exception|reject|hold|supplier had|waiting/i },
        { name: 'Money at risk', rx: /cost|money|risk|variance|paid|pay /i },
        { name: 'Rules', rx: /rule|tolerance|limit|gst/i },
        { name: 'Safety', rx: /fake|nric|account/i, groups: ['guardrail'] },
      ],
      flowLabel: ['FlowOps', 'three-way match'],
      boardsLabel: ['DataIQ', 'invoices · rules · results'],
      agentLabel: ['AgentIQ', 'AP Assistant'],
      decideLabel: ['Finance Manager', 'approves or holds'],
      knowledge: false,
      measured: ['tw-results', 'tw-models', 'tw-flow', 'tw-approvals', 'tw-assistant', 'guardrail', 'masking'],
      limitsMatch: /flowai|guardrails|masking|diagnostics/,
    },
  };

  /* -------------------------------------------------------------- the architecture diagram (one, both use cases) */
  // x, y = top-left in the 760 x 470 viewBox; nodes outside the box (staff, decide) sit left of x = 150.
  const arch = {
    nodes: {
      staff:     { x: 12,  y: 196, label: ['Staff site', 'the company’s website'] },
      decide:    { x: 12,  y: 330, label: ['A person', 'decides'] },
      intake:    { x: 172, y: 36,  label: ['FlowOps', 'intake webhook'] },
      classify:  { x: 318, y: 36,  label: ['DocIQ', 'classify'] },
      extract:   { x: 464, y: 36,  label: ['DocIQ', 'extract fields'] },
      flow:      { x: 614, y: 36,  label: ['FlowOps', 'flows'] },
      knowledge: { x: 172, y: 206, label: ['Knowledge Hub', 'contracts folder'] },
      dataiq:    { x: 464, y: 206, label: ['DataIQ', 'boards'] },
      llm:       { x: 614, y: 206, label: ['vLLM', 'Qwen 3.5, local'] },
      guard:     { x: 172, y: 376, label: ['Llama Guard 3', 'safety check'] },
      agent:     { x: 318, y: 376, label: ['AgentIQ', 'assistant'] },
      mask:      { x: 464, y: 376, label: ['PII masking', 'proxy'] },
    },
    edges: [
      ['staff', 'intake'], ['intake', 'classify'], ['classify', 'extract'], ['extract', 'dataiq'], ['extract', 'llm', 'direct'],
      ['dataiq', 'flow'], ['dataiq', 'staff'], ['staff', 'decide'], ['decide', 'dataiq'],
      ['staff', 'guard'], ['guard', 'agent'], ['agent', 'knowledge'], ['agent', 'dataiq'], ['agent', 'mask'], ['mask', 'llm'],
    ],
    w: 124, h: 52,
  };

  /* -------------------------------------------------------------- one-line explanations of each node */
  const nodeHelp = {
    staff: 'The company’s own website, used by staff.',
    decide: 'A person, where the rules say a person must decide.',
    intake: 'A FlowOps webhook receives each new document and hands it on.',
    classify: 'DocIQ works out what kind of document it is.',
    extract: 'DocIQ reads the fields and line items with the local model.',
    flow: 'FlowOps flows that run the rules: the daily notice check, the three-way match.',
    knowledge: 'The Knowledge Hub folder the assistant searches.',
    dataiq: 'DataIQ boards: records, rules and results as tables.',
    llm: 'The language model, Qwen 3.5 on vLLM, on the box.',
    guard: 'Llama Guard 3 checks every question first.',
    agent: 'The AgentIQ assistant staff talk to.',
    mask: 'The masking proxy hides personal data from the model and in the answer.',
  };

  window.CONTENT = { intro, ucs, arch, nodeHelp, PDF };
})();
