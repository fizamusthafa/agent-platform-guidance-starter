import { App } from '@modelcontextprotocol/ext-apps';
import { assess, policyPrompt, questions } from './guidance.mjs';

const $ = (id) => document.getElementById(id);
const form = $('assessment');
const result = $('result');
const handoff = $('handoff');
const send = $('send');
const status = $('status');
let edited = false;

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
}

function prefill(answers) {
  if (edited || !answers || typeof answers !== 'object') return;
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
  const app = new App({ name: 'Agent platform guidance', version: '1.0.0' });
  const setTheme = ({ theme } = {}) => {
    if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  };
  app.ontoolinput = ({ arguments: args }) => prefill(args);
  app.ontoolresult = ({ structuredContent }) => prefill(structuredContent?.answers);
  app.onhostcontextchanged = setTheme;
  await app.connect().then(() => {
    setTheme(app.getHostContext());
    send.hidden = !app.getHostCapabilities()?.message?.text;
  }).catch((error) => console.warn('Copilot bridge unavailable; use the review prompt.', error));

  send.addEventListener('click', async () => {
    const text = $('prompt').value;
    send.disabled = true;
    try {
      const response = await app.sendMessage({ role: 'user', content: [{ type: 'text', text }] }, { timeout: 8000 });
      if (response.isError) throw new Error('The host rejected the message.');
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
