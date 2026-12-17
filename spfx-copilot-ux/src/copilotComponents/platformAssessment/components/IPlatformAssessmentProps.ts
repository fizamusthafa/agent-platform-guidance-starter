import type { AssessmentProperties } from '../../../model/guidance';

export interface IPlatformAssessmentProps {
  initial: AssessmentProperties;
  dark: boolean;
  fullscreen: boolean;
  targetDocument?: Document;
  onExpand?: () => Promise<void>;
  onOpenLink: (url: string) => Promise<void>;
  onUpdateContext: (content: string) => Promise<void>;
  onFollowUp: (content: string) => Promise<void>;
}
