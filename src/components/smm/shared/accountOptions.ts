import type { TokenOption } from '@/components/pickers/TokenPicker';
import { SMM_ACCOUNT_TYPES } from '@/types/firestore';

/** The picker value standing for `assigned: null`. */
export const UNASSIGNED = '__unassigned__';

export const UNASSIGNED_OPTION: TokenOption[] = [{ id: UNASSIGNED, label: 'Unassigned' }];

export const STATUS_OPTIONS = [{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }];

export const TYPE_OPTIONS: TokenOption[] = SMM_ACCOUNT_TYPES.map(type => ({ id: type, label: type }));
