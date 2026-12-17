export const SOURCE = 'https://learn.microsoft.com/en-us/agents/agentic-choice/';
export const WIZARD = 'https://microsoft.github.io/m365-copilot-studio-what-to-build-where/';

export const questions = {
  audience: {
    prompt: 'Who will use the agent?',
    options: {
      self: 'Just me',
      team: 'A team or employees across the organization',
      external: 'Customers, partners, or other external users',
    },
  },
  channel: {
    prompt: 'Where will they use it?',
    options: {
      m365: 'Microsoft 365 Copilot',
      teams: 'Microsoft Teams',
      custom: 'A website, custom app, or multiple channels',
    },
  },
  direction: {
    prompt: 'Who directs the work?',
    options: {
      employee: 'The employee decides what to do next',
      organization: 'The organization sets the process and controls',
    },
  },
  job: {
    prompt: 'What does it need to do?',
    options: {
      general: 'Answer questions or help with everyday work using approved knowledge',
      dedicated: 'Help with a specific, repeatable task in Copilot',
      crossApp: 'Carry out complex work across apps under employee direction',
      managed: 'Follow a business process or be operated and supported by IT',
      standard: 'Maintain an existing Standard agent or support rule-driven dialogue, voice, or live handoff',
      customEngine: 'Run our own models or orchestration',
    },
  },
};

const paths = {
  chat: {
    title: 'Microsoft 365 Copilot Chat with plugins',
    reason: 'Employees are directing everyday work and can start with approved knowledge and integrations in Chat.',
    check: 'Check plugin access, knowledge permissions, and any usage-based billing.',
  },
  declarative: {
    title: 'Declarative agent in Microsoft 365 Copilot',
    reason: 'The task has a defined scope, with employees directing the conversation.',
    check: 'Confirm the knowledge and actions you need, where the agent can run, and who will support it.',
  },
  cowork: {
    title: 'Microsoft Copilot Cowork',
    reason: 'An employee directs complex cross-app work. Start with Cowork and extend it with approved skills or connectors if needed.',
    check: 'Confirm supported apps, access policies, and Copilot Credit limits.',
  },
  studio: {
    title: 'Microsoft Copilot harness in Copilot Studio',
    reason: 'The organization owns the process or needs IT to operate the solution.',
    check: 'Confirm channel and connector support, name a production owner, and plan for monitoring and credits.',
  },
  standard: {
    title: 'Evaluate the Standard harness in Copilot Studio',
    reason: 'Maintaining an existing Standard agent or needing topic-driven dialogue, voice, or live handoff changes the harness choice.',
    check: 'Confirm the exact capability and channel before choosing a harness.',
  },
  review: {
    title: 'Review the audience and channel before choosing',
    reason: 'External users, a custom or multichannel deployment, Teams, or a custom engine can change which options are available.',
    check: 'Confirm audience access, supported channels, and who will own hosting and authentication.',
  },
};

export function assess(answers) {
  if (!Object.entries(questions).every(([key, { options }]) => Object.hasOwn(options, answers[key]))) {
    throw new Error('Choose a valid answer for each question.');
  }
  const { audience, channel, direction, job } = answers;
  let id;
  if (audience === 'external' || channel === 'custom' || job === 'customEngine') id = 'review';
  else if (job === 'standard') id = 'standard';
  else if (direction === 'organization' || job === 'managed') id = 'studio';
  else if (channel === 'teams') id = 'review';
  else if (job === 'crossApp') id = 'cowork';
  else if (job === 'dedicated') id = 'declarative';
  else id = 'chat';
  const result = { id, ...paths[id], source: SOURCE };
  if (id === 'review' && job === 'customEngine') {
    result.check = 'Evaluate the Microsoft 365 Agents SDK for a custom engine. Verify supported channels, authentication, and runtime ownership before committing.';
  }
  return result;
}

// Copilot does not pass a widget's model context to the model, so the card reports user changes as a chat message.
export function cardUpdate(answers, recommendation, before = {}) {
  const changed = Object.entries(questions)
    .filter(([key]) => answers[key] !== before[key])
    .map(([key, { prompt, options }]) => `"${prompt}" to "${options[answers[key]]}"`);
  if (!changed.length) return '';
  return `In the assessment card I changed ${changed.join(', ')}. It now recommends ${recommendation.title}.`;
}

export function policyPrompt(answers, recommendation) {
  const selections = Object.entries(questions).map(([key, { prompt, options }]) => `${prompt} ${options[answers[key]]}`);
  return [
    'Review this agent platform assessment using the company policy skills available to you.',
    ...selections,
    `Public guidance baseline: ${recommendation.title}.`,
    'List any applicable approval or restriction separately and cite the policy ID, section, and owner. If no approved company policy is available, say so.',
  ].join('\n');
}
