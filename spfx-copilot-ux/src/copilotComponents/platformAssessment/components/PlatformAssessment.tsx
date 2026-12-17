import * as React from 'react';
import {
  Body1, Button, Caption1, Dropdown, Field, FluentProvider, IdPrefixProvider, Link, MessageBar, MessageBarBody,
  Option, Subtitle1, Subtitle2, Text, makeStyles, tokens, webDarkTheme, webLightTheme
} from '@fluentui/react-components';
import { ArrowExpand20Regular, ArrowReset20Regular, ChatSparkle20Regular, Open16Regular } from '@fluentui/react-icons';
import {
  WIZARD, assess, cardUpdate, isComplete, modelContext, optionLabel, policyPrompt, questionKeys, questions, sanitize,
  type AssessmentProperties, type QuestionKey
} from '../../../model/guidance';
import type { IPlatformAssessmentProps } from './IPlatformAssessmentProps';

const useStyles = makeStyles({
  root: {
    color: tokens.colorNeutralForeground1, backgroundColor: tokens.colorNeutralBackground1,
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL}`, display: 'flex', flexDirection: 'column',
    gap: tokens.spacingVerticalM, boxSizing: 'border-box', minWidth: 0
  },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: tokens.spacingHorizontalM },
  titles: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  muted: { color: tokens.colorNeutralForeground3 },
  grid: {
    display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL}`,
    '@media (max-width: 560px)': { gridTemplateColumns: 'minmax(0, 1fr)' }
  },
  dropdown: { minWidth: 0, width: '100%' },
  workspace: {
    display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: tokens.spacingHorizontalXXL, alignItems: 'start',
    '@media (max-width: 760px)': { gridTemplateColumns: 'minmax(0, 1fr)' }
  },
  stack: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: tokens.spacingVerticalM },
  result: {
    display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS,
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL}`, borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground2, borderLeft: `3px solid ${tokens.colorBrandStroke1}`
  },
  pending: {
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalL}`, borderRadius: tokens.borderRadiusMedium,
    border: `1px dashed ${tokens.colorNeutralStroke2}`
  },
  footer: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: tokens.spacingHorizontalS,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`, paddingTop: tokens.spacingVerticalS
  },
  actions: { display: 'flex', gap: tokens.spacingHorizontalS, flexWrap: 'wrap' }
});

const message = (error: unknown): string => error instanceof Error ? error.message : 'The host rejected the request.';

function Assessment(props: IPlatformAssessmentProps): React.ReactElement {
  const styles = useStyles();
  const [answers, setAnswers] = React.useState<AssessmentProperties>(() => sanitize(props.initial));
  const [busy, setBusy] = React.useState(false);
  const [sent, setSent] = React.useState(false);
  const [error, setError] = React.useState('');
  const { onExpand, onUpdateContext, onFollowUp, fullscreen } = props;
  const complete = isComplete(answers);
  const recommendation = complete ? assess(answers) : undefined;
  const remaining = questionKeys.filter((key) => !answers[key]).length;
  // What the conversation last saw, so leaving full screen reports only the user's own changes.
  const agentAnswers = React.useRef<AssessmentProperties>(answers);
  const wasFullscreen = React.useRef(fullscreen);
  const latest = React.useRef(answers);
  latest.current = answers;

  React.useEffect(() => {
    if (wasFullscreen.current && !fullscreen) {
      const text = cardUpdate(latest.current, agentAnswers.current);
      if (text) {
        agentAnswers.current = latest.current;
        onFollowUp(text).catch((reason) => setError(`Copilot was not told about your changes: ${message(reason)}`));
      }
    }
    wasFullscreen.current = fullscreen;
  }, [fullscreen, onFollowUp]);

  React.useEffect(() => {
    let active = true;
    onUpdateContext(modelContext(answers)).catch((reason) => { if (active) setError(`Copilot context was not updated: ${message(reason)}`); });
    return () => { active = false; };
  }, [answers, onUpdateContext]);

  const choose = (key: QuestionKey, value: string | undefined): void => {
    setSent(false);
    setError('');
    setAnswers((current) => sanitize({ ...current, [key]: value }));
  };

  const run = async (operation: () => Promise<void>, onDone?: () => void): Promise<void> => {
    setBusy(true);
    setError('');
    try {
      await operation();
      onDone?.();
    } catch (reason) {
      setError(message(reason));
    } finally {
      setBusy(false);
    }
  };

  return <div className={styles.root}>
    <div className={styles.header}>
      <div className={styles.titles}>
        <Subtitle2 as="h2">Who will use the agent, and where?</Subtitle2>
        <Caption1 className={styles.muted}>Answer four questions to get a starting point from Microsoft&apos;s agent platform guidance.</Caption1>
      </div>
      {onExpand && !fullscreen && <Button appearance="subtle" icon={<ArrowExpand20Regular />} aria-label="Open full screen" title="Open full screen"
        onClick={() => run(onExpand)} />}
    </div>

    <div className={fullscreen ? styles.workspace : undefined}>
    <div className={fullscreen ? styles.stack : styles.grid}>
      {questionKeys.map((key) => {
        const value = answers[key] as string | undefined;
        return <Field key={key} label={questions[key].prompt}>
          <Dropdown className={styles.dropdown} placeholder="Choose an answer" value={value ? optionLabel(key, value) : ''}
            selectedOptions={value ? [value] : []} onOptionSelect={(_, data) => choose(key, data.optionValue)}>
            {Object.keys(questions[key].options).map((option) => <Option key={option} value={option}>{optionLabel(key, option)}</Option>)}
          </Dropdown>
        </Field>;
      })}
    </div>

    {recommendation ? <section className={styles.result} aria-live="polite">
      <Caption1 className={styles.muted}>Public guidance baseline</Caption1>
      <Subtitle1 as="h3">{recommendation.title}</Subtitle1>
      <Body1>{recommendation.reason}</Body1>
      <Text><strong>Before you build:</strong> {recommendation.check}</Text>
    </section> : <div className={styles.pending}>
      <Caption1 className={styles.muted}>{remaining} {remaining === 1 ? 'question' : 'questions'} left. The recommendation appears when every question has an answer.</Caption1>
    </div>}
    </div>

    {error && <MessageBar intent="error"><MessageBarBody>{error}</MessageBarBody></MessageBar>}
    {sent && <MessageBar intent="success"><MessageBarBody>Sent to Copilot. The policy review continues in the conversation.</MessageBarBody></MessageBar>}

    <div className={styles.footer}>
      <div className={styles.actions}>
        <Button appearance="primary" icon={<ChatSparkle20Regular />} disabled={!recommendation || busy}
          onClick={() => recommendation && complete
            ? run(() => onFollowUp(policyPrompt(answers, recommendation)), () => { agentAnswers.current = answers; setSent(true); })
            : undefined}>
          Check company policy in Copilot
        </Button>
        <Button appearance="subtle" icon={<ArrowReset20Regular />} disabled={busy || !questionKeys.some((key) => answers[key])}
          onClick={() => { setAnswers({}); setSent(false); setError(''); }}>
          Start over
        </Button>
      </div>
      <Link onClick={() => run(() => props.onOpenLink(WIZARD))}>
        Microsoft guidance <Open16Regular style={{ verticalAlign: 'text-bottom' }} />
      </Link>
    </div>
  </div>;
}

export default function PlatformAssessment(props: IPlatformAssessmentProps): React.ReactElement {
  const prefix = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return <IdPrefixProvider value={`platform-assessment-${prefix}`}>
    <FluentProvider theme={props.dark ? webDarkTheme : webLightTheme} targetDocument={props.targetDocument} style={{ width: '100%' }}>
      <Assessment {...props} />
    </FluentProvider>
  </IdPrefixProvider>;
}
