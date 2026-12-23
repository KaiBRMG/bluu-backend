import { countryCodes } from '@/lib/countryData';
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

/** What every step is given. */
export interface StepProps {
  form: FormState;
  errors: Record<string, string>;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

export const dialCodeOf = (country: string) => countryCodes.find((c) => c.code === country)?.dialCode ?? '';
