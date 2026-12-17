import * as React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BaseCopilotComponent, createCopilotTextContent } from '@microsoft/sp-copilot-component';
import PlatformAssessment from './components/PlatformAssessment';
import type { IPlatformAssessmentProps } from './components/IPlatformAssessmentProps';
import type { IPlatformAssessmentCopilotComponentProperties } from './PlatformAssessmentCopilotComponentProperties';

export default class PlatformAssessmentCopilotComponent extends BaseCopilotComponent<IPlatformAssessmentCopilotComponentProperties> {
  private _root: Root | undefined;

  private readonly _expand = async (): Promise<void> => {
    await this.requestDisplayModeAsync('fullscreen');
  };

  private readonly _openLink = async (url: string): Promise<void> => {
    await this.context.copilotBridge.openLinkAsync(url);
  };

  private readonly _updateContext = async (content: string): Promise<void> => {
    await this.context.copilotBridge.updateModelContextAsync({
      content: [createCopilotTextContent(content)]
    });
  };

  private readonly _followUp = async (content: string): Promise<void> => {
    const result = await this.context.copilotBridge.sendFollowUpMessageAsync([
      createCopilotTextContent(content)
    ]);
    if (result.isError) throw new Error('Copilot rejected the message. Ask for a company policy review in the conversation instead.');
  };

  protected render(): void {
    const props: IPlatformAssessmentProps = {
      initial: this.properties,
      dark: this.hostContext.theme === 'dark',
      fullscreen: this.hostContext.displayMode === 'fullscreen',
      targetDocument: this.context.domElement.ownerDocument,
      onExpand: this._expand,
      onOpenLink: this._openLink,
      onUpdateContext: this._updateContext,
      onFollowUp: this._followUp
    };
    if (!this._root) this._root = createRoot(this.context.domElement);
    this._root.render(React.createElement(PlatformAssessment, props));
  }

  protected async onTeardown(): Promise<void> {
    this._root?.unmount();
    this._root = undefined;
  }
}