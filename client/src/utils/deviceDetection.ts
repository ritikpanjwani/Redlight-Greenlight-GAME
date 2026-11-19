/**
 * Device capability detection and responsive hardware profiling for mobile web compatibility
 */

export interface DeviceProfile {
  isTouchDevice: boolean;
  isMobile: boolean;
  isTablet: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  hardwareConcurrency: number;
  deviceMemoryGB: number;
  recommendedQuality: 'low' | 'medium' | 'high';
  recommendedPixelRatio: number;
}

export function detectDeviceCapabilities(): DeviceProfile {
  if (typeof window === 'undefined') {
    return {
      isTouchDevice: false,
      isMobile: false,
      isTablet: false,
      isIOS: false,
      isAndroid: false,
      hardwareConcurrency: 4,
      deviceMemoryGB: 4,
      recommendedQuality: 'high',
      recommendedPixelRatio: 1,
    };
  }

  const isTouchDevice =
    'ontouchstart' in window ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (typeof navigator !== 'undefined' &&
      navigator.platform === 'MacIntel' &&
      navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);

  const screenDimMin = Math.min(window.innerWidth, window.innerHeight);
  const screenDimMax = Math.max(window.innerWidth, window.innerHeight);

  const isMobile =
    isTouchDevice &&
    (isAndroid || isIOS || /Mobile/i.test(ua) || screenDimMin < 600 || screenDimMax < 1024);

  const isTablet =
    isTouchDevice && !isMobile && screenDimMin >= 600 && screenDimMax <= 1366;

  const hardwareConcurrency =
    typeof navigator !== 'undefined' && navigator.hardwareConcurrency
      ? navigator.hardwareConcurrency
      : 4;

  const deviceMemoryGB =
    typeof navigator !== 'undefined' && (navigator as any).deviceMemory
      ? (navigator as any).deviceMemory
      : 4;

  // Determine quality tier based on device constraints
  let recommendedQuality: 'low' | 'medium' | 'high' = 'high';

  if (isMobile) {
    if (hardwareConcurrency <= 4 || deviceMemoryGB <= 3) {
      recommendedQuality = 'low';
    } else {
      recommendedQuality = 'medium';
    }
  } else if (isTablet) {
    recommendedQuality = hardwareConcurrency > 4 ? 'medium' : 'low';
  } else {
    // Desktop: high unless extremely low-spec CPU
    recommendedQuality = hardwareConcurrency <= 2 ? 'medium' : 'high';
  }

  const rawDpr = window.devicePixelRatio || 1;
  let recommendedPixelRatio = 1.0;
  if (recommendedQuality === 'low') {
    recommendedPixelRatio = 1.0;
  } else if (recommendedQuality === 'medium') {
    recommendedPixelRatio = Math.min(rawDpr, 1.25);
  } else {
    recommendedPixelRatio = Math.min(rawDpr, 2.0);
  }

  return {
    isTouchDevice,
    isMobile,
    isTablet,
    isIOS,
    isAndroid,
    hardwareConcurrency,
    deviceMemoryGB,
    recommendedQuality,
    recommendedPixelRatio,
  };
}
