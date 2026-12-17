import { z } from 'zod';
import { propertiesSchema, type AssessmentProperties } from '../../model/guidance';

export type IPlatformAssessmentCopilotComponentProperties = AssessmentProperties;
export default z.toJSONSchema(propertiesSchema, { target: 'draft-7' });