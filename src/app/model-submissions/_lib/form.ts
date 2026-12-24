import { countryCodes } from '@/lib/countryData';
import type { StepId } from '@/lib/modelSubmissions';
import type { Sexuality } from '@/types/modelSubmission';

export interface FormState {
  name: string;
  email: string;
  telegram: string;
  /** ISO country code — the dial code is derived, never stored on its own. */
  whatsappCountry: string;
  whatsappNumber: string;
  hasOnlyFans: boolean | null;
  age: string;
  country: string;
  city: string;
  sexuality: Sexuality | '';
  /** Bare usernames. The schema turns each into a full profile URL. */
  socialInstagram: string;
  socialTwitter: string;
  socialReddit: string;
  socialOther: string;
  trialLink: string;
}

export const EMPTY_FORM: FormState = {
  name: '',
  email: '',
  telegram: '',
  whatsappCountry: '',
  whatsappNumber: '',
  hasOnlyFans: null,
  age: '',
  country: '',
  city: '',
  sexuality: '',
  socialInstagram: '',
  socialTwitter: '',
  socialReddit: '',
  socialOther: '',
  trialLink: '',
};

/**
 * Which error messages a given control clears as it is edited.
 *
 * Most fields clear their own, but the two cross-field rules ("one contact
 * method", "at least one social page") are reported on synthetic keys that no
 * single input owns. Without this map, a `contact` error would sit under the
 * fields the applicant is actively fixing until they pressed Continue again.
 */
export const CLEARS_ERRORS: Partial<Record<keyof FormState, readonly string[]>> = {
  telegram: ['telegram', 'contact'],
  whatsappCountry: ['whatsapp', 'contact'],
  whatsappNumber: ['whatsapp', 'contact'],
  socialInstagram: ['socialInstagram', 'socials'],
  socialTwitter: ['socialTwitter', 'socials'],
  socialReddit: ['socialReddit', 'socials'],
  socialOther: ['socialOther', 'socials'],
};

/** The questions of every step but `about`, which holds the rest. */
const STEP_KEYS: Partial<Record<StepId, readonly string[]>> = {
  info: ['name', 'email', 'telegram', 'whatsapp', 'contact'],
  onlyfans: ['trialLink', 'earningsPhotoIds'],
  photos: ['selfieIds', 'bodyPhotoIds'],
};

/** Where the first refused answer is, so a refusal on submit can take them to it. */
export function firstStepWithError(steps: readonly StepId[], errors: Record<string, string>): number {
  const stepOf = (key: string): StepId =>
    (Object.keys(STEP_KEYS) as StepId[]).find((id) => STEP_KEYS[id]?.includes(key)) ?? 'about';
  const at = Object.keys(errors).filter((key) => errors[key]).map((key) => steps.indexOf(stepOf(key))).filter((i) => i >= 0);
  return at.length ? Math.min(...at) : -1;
}

/** What every step is given. */
export interface StepProps {
  form: FormState;
  errors: Record<string, string>;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

export const dialCodeOf = (country: string) => countryCodes.find((c) => c.code === country)?.dialCode ?? '';
