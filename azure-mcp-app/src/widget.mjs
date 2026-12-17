import { App } from '@modelcontextprotocol/ext-apps';
import { assess, cardUpdate, policyPrompt, questions } from './guidance.mjs';

const $ = (id) => document.getElementById(id);
const form = $('assessment');
const result = $('result');
const handoff = $('handoff');
const send = $('send');
const status = $('status');
const expand = $('expand');
const ICONS = {
  fullscreen: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 3h5v1.5H4.5V8H3V3Zm9 0h5v5h-1.5V4.5H12V3ZM3 12h1.5v3.5H8V17H3v-5Zm12.5 0H17v5h-5v-1.5h3.5V12Z"/></svg>',
  inline: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6.5 3H8v5H3V6.5h3.5V3ZM12 3h1.5v3.5H17V8h-5V3ZM3 12h5v5H6.5v-3.5H3V12Zm9 0h5v1.5h-3.5V17H12v-5Z"/></svg>',
};
let edited = false;
let app;
let displayMode = 'inline';
// What the agent last saw, so leaving full screen can report only the user's own changes.
let agentAnswers = {};

for (const [id, { prompt, options }] of Object.entries(questions)) {
  const label = document.createElement('label');
  label.append(prompt);
  const select = document.createElement('select');
  select.name = id;
  select.required = true;
  const placeholder = new Option('Select one', '', true, true);
  placeholder.disabled = true;
  select.add(placeholder);
  for (const [value, text] of Object.entries(options)) select.add(new Option(text, value));
  label.append(select);
  $('fields').append(label);
}

function render(focus = false) {
  const answers = Object.fromEntries(new FormData(form));
  const recommendation = assess(answers);
  $('recommendation').textContent = recommendation.title;
  $('reason').textContent = recommendation.reason;
  $('check').textContent = recommendation.check;
  $('prompt').value = policyPrompt(answers, recommendation);
  handoff.hidden = true;
  status.textContent = '';
  result.hidden = false;
  if (focus) $('recommendation').focus();
  app?.updateModelContext({ content: [{ type: 'text', text: `The assessment card shows: ${$('prompt').value}` }] }).catch(() => undefined);
}

function prefill(answers) {
  if (!answers || typeof answers !== 'object') return;
  for (const key of Object.keys(questions)) if (answers[key]) agentAnswers[key] = answers[key];
  if (edited) return;
  for (const [key, { options }] of Object.entries(questions)) {
    if (Object.hasOwn(options, answers[key])) form.elements.namedItem(key).value = answers[key];
  }
  if (form.checkValidity()) render();
}

function clearResult() {
  edited = true;
  result.hidden = true;
  $('prompt').value = '';
}

form.addEventListener('change', clearResult);
form.addEventListener('reset', clearResult);
form.addEventListener('submit', (event) => {
  event.preventDefault();
  render(true);
});

function showPrompt() {
  handoff.hidden = false;
  $('prompt').focus();
  $('prompt').select();
}
$('show-prompt').addEventListener('click', showPrompt);

if (window.parent !== window) {
  app = new App({ name: 'Agent platform guidance', version: '1.1.0' });
  const setTheme = ({ theme } = {}) => {
    if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  };
  const canMessage = () => !!app.getHostCapabilities()?.message?.text;
  const reportChanges = () => {
    if (result.hidden || !canMessage()) return;
    const answers = Object.fromEntries(new FormData(form));
    const text = cardUpdate(answers, assess(answers), agentAnswers);
    if (!text) return;
    agentAnswers = { ...answers };
    app.sendMessage({ role: 'user', content: [{ type: 'text', text }] }).catch((error) => console.warn('Could not update the chat.', error));
  };
  const setMode = (mode) => {
    if (!mode || mode === displayMode) return;
    const leaving = displayMode === 'fullscreen' && mode !== 'fullscreen';
    displayMode = mode;
    document.documentElement.dataset.mode = mode;
    const full = mode === 'fullscreen';
    expand.innerHTML = full ? ICONS.inline : ICONS.fullscreen;
    expand.setAttribute('aria-label', full ? 'Exit full screen' : 'Full screen');
    expand.title = expand.getAttribute('aria-label');
    if (leaving) reportChanges();
  };
  const onContext = (context = {}) => {
    setTheme(context);
    setMode(context.displayMode);
  };
  app.ontoolinput = ({ arguments: args }) => prefill(args);
  app.ontoolresult = ({ structuredContent }) => prefill(structuredContent?.answers);
  app.onhostcontextchanged = onContext;
  await app.connect().then(() => {
    const context = app.getHostContext() ?? {};
    onContext(context);
    expand.innerHTML = displayMode === 'fullscreen' ? ICONS.inline : ICONS.fullscreen;
    expand.hidden = !context.availableDisplayModes?.includes('fullscreen');
    send.hidden = !canMessage();
  }).catch((error) => console.warn('Copilot bridge unavailable; use the review prompt.', error));

  expand.addEventListener('click', async () => {
    try {
      const { mode } = await app.requestDisplayMode({ mode: displayMode === 'fullscreen' ? 'inline' : 'fullscreen' });
      setMode(mode);
    } catch (error) {
      console.warn('Could not change the display mode.', error);
    }
  });

  send.addEventListener('click', async () => {
    const text = $('prompt').value;
    send.disabled = true;
    try {
      const response = await app.sendMessage({ role: 'user', content: [{ type: 'text', text }] }, { timeout: 8000 });
      if (response.isError) throw new Error('The host rejected the message.');
      agentAnswers = Object.fromEntries(new FormData(form));
      if ($('prompt').value === text) status.textContent = 'Sent to Copilot for a company policy review.';
    } catch (error) {
      console.warn('Could not send the policy review request.', error);
      if ($('prompt').value === text) {
        status.textContent = 'Could not send to Copilot. Copy the review prompt instead.';
        showPrompt();
      }
    } finally {
      send.disabled = false;
    }
  });
}
