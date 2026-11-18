/**
 * Guest Identity and Username Validation for GREEN LIGHT AND RED LIGHT
 */

export interface NameValidationResult {
  isValid: boolean;
  cleanName: string;
  sanitized: string;
  error: string | null;
}

export const USERNAME_REGEX = /^[a-zA-Z0-9_-]+$/;

export function validateGuestName(rawName: string): NameValidationResult {
  const clean = rawName.trim();
  if (!clean) {
    return {
      isValid: false,
      cleanName: '',
      sanitized: '',
      error: 'Username cannot be empty',
    };
  }
  if (clean.length < 2) {
    return {
      isValid: false,
      cleanName: clean,
      sanitized: clean,
      error: 'Username must be at least 2 characters',
    };
  }
  if (clean.length > 16) {
    return {
      isValid: false,
      cleanName: clean.slice(0, 16),
      sanitized: clean.slice(0, 16),
      error: 'Username cannot exceed 16 characters',
    };
  }
  if (!USERNAME_REGEX.test(clean)) {
    return {
      isValid: false,
      cleanName: clean,
      sanitized: clean,
      error: 'Only letters, numbers, underscores, and hyphens allowed',
    };
  }
  return {
    isValid: true,
    cleanName: clean,
    sanitized: clean,
    error: null,
  };
}

export function generateSuggestedGuestName(): string {
  const randomNum = Math.floor(100 + Math.random() * 900); // e.g. 482 -> Player482
  return `Player${randomNum}`;
}

const STORAGE_KEY = 'glrl_guest_username';

export function getStoredGuestName(): string {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const res = validateGuestName(stored);
        if (res.isValid) {
          return res.cleanName;
        }
      }
    } catch (e) {
      // LocalStorage access restricted / private browsing fallback
    }
  }
  const generated = generateSuggestedGuestName();
  saveStoredGuestName(generated);
  return generated;
}

export function saveStoredGuestName(name: string): boolean {
  const res = validateGuestName(name);
  if (res.isValid && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, res.cleanName);
      return true;
    } catch (e) {
      return false;
    }
  }
  return false;
}
