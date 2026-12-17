// TypeScript port of azure-mcp-app/src/guidance.mjs. test/guidance.test.ts checks both give the same results.
import { z } from 'zod';

export const SOURCE = 'https://learn.microsoft.com/en-us/agents/agentic-choice/';
export const WIZARD = 'https://microsoft.github.io/m365-copilot-studio-what-to-build-where/';

export const questions = {
  audience: {
    prompt: 'Who will use the agent?',
    options: {
      self: 'Just me',
      team: 'A team or employees across the organization',
      external: 'Customers, partners, or other external users'
    }
  },
  channel: {
    prompt: 'Where will they use it?',
    options: {
      m365: 'Microsoft 365 Copilot',
      teams: 'Microsoft Teams',
      custom: 'A website, custom app, or multiple channels'
    }
  },
  direction: {
    prompt: 'Who directs the work?',
    options: {
      employee: 'The employee decides what to do next',
      organization: 'The organization sets the process and controls'
    }
  },
  job: {
    prompt: 'What does it need to do?',
    options: {
      general: 'Answer questions or help with everyday work using approved knowledge',
      dedicated: 'Help with a specific, repeatable task in Copilot',
      crossApp: 'Carry out complex work across apps under employee direction',
      managed: 'Follow a business process or be operated and supported by IT',
      standard: 'Maintain an existing Standard agent or support rule-driven dialogue, voice, or live handoff',
      customEngine: 'Run our own models or orchestration'
    }
  }
} as const;

export type QuestionKey = keyof typeof questions;
export type Answers = { [K in QuestionKey]: keyof (typeof questions)[K]['options'] };
export type AssessmentProperties = Partial<Answers>;
export const questionKeys = Object.keys(questions) as QuestionKey[];

export interface Recommendation {
  id: 'chat' | 'declarative' | 'cowork' | 'studio' | 'standard' | 'review';
  title: string;
  reason: string;
  check: string;
  source: string;
}

const paths: Record<Recommendation['id'], Omit<Recommendation, 'id' | 'source'>> = {
  chat: {
    title: 'Microsoft 365 Copilot Chat with plugins',
    reason: 'Employees are directing everyday work and can start with approved knowledge and integrations in Chat.',
    check: 'Check plugin access, knowledge permissions, and any usage-based billing.'
  },
  declarative: {
    title: 'Declarative agent in Microsoft 365 Copilot',
    reason: 'The task has a defined scope, with employees directing the conversation.',
    check: 'Confirm the knowledge and actions you need, where the agent can run, and who will support it.'
  },
  cowork: {
    title: 'Microsoft Copilot Cowork',
    reason: 'An employee directs complex cross-app work. Start with Cowork and extend it with approved skills or connectors if needed.',
    check: 'Confirm supported apps, access policies, and Copilot Credit limits.'
  },
  studio: {
    title: 'Microsoft Copilot harness in Copilot Studio',
    reason: 'The organization owns the process or needs IT to operate the solution.',
    check: 'Confirm channel and connector support, name a production owner, and plan for monitoring and credits.'
  },
  standard: {
    title: 'Evaluate the Standard harness in Copilot Studio',
    reason: 'Maintaining an existing Standard agent or needing topic-driven dialogue, voice, or live handoff changes the harness choice.',
    check: 'Confirm the exact capability and channel before choosing a harness.'
  },
  review: {
    title: 'Review the audience and channel before choosing',
    reason: 'External users, a custom or multichannel deployment, Teams, or a custom engine can change which options are available.',
    check: 'Confirm audience access, supported channels, and who will own hosting and authentication.'
  }
};

const optionKeys = (key: QuestionKey): [string, ...string[]] => Object.keys(questions[key].options) as [string, ...string[]];

// Kept small on purpose: SPFx embeds tool properties in the SharePoint bootstrap URL.
export const propertiesSchema = z.object({
  audience: z.enum(optionKeys('audience')).optional().describe(questions.audience.prompt),
  channel: z.enum(optionKeys('channel')).optional().describe(questions.channel.prompt),
  direction: z.enum(optionKeys('direction')).optional().describe(questions.direction.prompt),
  job: z.enum(optionKeys('job')).optional().describe(questions.job.prompt)
}).strict();

const has = (object: object, key: unknown): boolean =>
  typeof key === 'string' && Object.prototype.hasOwnProperty.call(object, key);

export function isComplete(answers: Partial<Record<QuestionKey, unknown>>): answers is Answers {
  return questionKeys.every((key) => has(questions[key].options, answers[key]));
}

// Drops unknown keys and values so the card never trusts what the model passed.
export function sanitize(input: unknown): AssessmentProperties {
  const result: Record<string, string> = {};
  if (typeof input !== 'object' || input === null) return result;
  for (const key of questionKeys) {
    const value = (input as Record<string, unknown>)[key];
    if (has(questions[key].options, value)) result[key] = value as string;
  }
  return result as AssessmentProperties;
}

export function assess(answers: Partial<Record<QuestionKey, unknown>>): Recommendation {
  if (!isComplete(answers)) throw new Error('Choose a valid answer for each question.');
  const { audience, channel, direction, job } = answers;
  let id: Recommendation['id'];
  if (audience === 'external' || channel === 'custom' || job === 'customEngine') id = 'review';
  else if (job === 'standard') id = 'standard';
  else if (direction === 'organization' || job === 'managed') id = 'studio';
  else if (channel === 'teams') id = 'review';
  else if (job === 'crossApp') id = 'cowork';
  else if (job === 'dedicated') id = 'declarative';
  else id = 'chat';
  const result: Recommendation = { id, ...paths[id], source: SOURCE };
  if (id === 'review' && job === 'customEngine') {
    result.check = 'Evaluate the Microsoft 365 Agents SDK for a custom engine. Verify supported channels, authentication, and runtime ownership before committing.';
  }
  return result;
}

export const optionLabel = (key: QuestionKey, value: string): string =>
  (questions[key].options as Record<string, string>)[value];

const selections = (answers: AssessmentProperties): string[] =>
  questionKeys.filter((key) => answers[key]).map((key) => `${questions[key].prompt} ${optionLabel(key, answers[key] as string)}`);

export function policyPrompt(answers: Answers, recommendation: Recommendation): string {
  return [
    'Review this agent platform assessment using the company policy skills available to you.',
    ...selections(answers),
    `Public guidance baseline: ${recommendation.title}.`,
    'List any applicable approval or restriction separately and cite the policy ID, section, and owner. If no approved company policy is available, say so.'
  ].join('\n');
}

// Copilot does not pass the component's model context to the model, so leaving full screen reports user changes as a chat message.
export function cardUpdate(answers: AssessmentProperties, before: AssessmentProperties): string {
  if (!isComplete(answers)) return '';
  const changed = questionKeys.filter((key) => answers[key] !== before[key])
    .map((key) => `"${questions[key].prompt}" to "${optionLabel(key, answers[key] as string)}"`);
  if (!changed.length) return '';
  return `In the assessment card I changed ${changed.join(', ')}. It now recommends ${assess(answers).title}.`;
}

// What Copilot knows about the card's current state without the user sending a message.
export function modelContext(answers: AssessmentProperties): string {
  if (!isComplete(answers)) {
    const chosen = selections(answers);
    return chosen.length
      ? `The user is filling in the agent platform assessment. Answers so far:\n${chosen.join('\n')}`
      : 'The agent platform assessment is open and has no answers yet.';
  }
  const recommendation = assess(answers);
  return ['The user completed the agent platform assessment.', ...selections(answers), `Public guidance baseline: ${recommendation.title}. ${recommendation.check}`].join('\n');
}
