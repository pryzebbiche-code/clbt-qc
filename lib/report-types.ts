import { IS_DEMO } from './env';
export { ALERT_STATUS_LABEL, NC_STATUS_LABEL } from './types';
export type { Alert, CorrectiveAction, NonConformity } from './types';
export const IS_DEMO_LABEL = IS_DEMO ? 'DONNÉES FICTIVES (démonstration) · ' : '';
