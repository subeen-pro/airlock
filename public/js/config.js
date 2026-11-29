// 1. Firebase console > Project settings > Your apps > Web app > SDK setup and configuration.
//    Paste your config object here. (A Firebase web config is not a secret.)
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyB-JokPr-7PmXs0Zr3eZhKvAHwXt2OJyjA',
  authDomain: 'airlock-hybrid-84817.firebaseapp.com',
  projectId: 'airlock-hybrid-84817',
  storageBucket: 'airlock-hybrid-84817.firebasestorage.app',
  messagingSenderId: '913218691545',
  appId: '1:913218691545:web:da7be126be8358237f39c8',
};

// 2. App Check (required by Firebase AI Logic). Pick one:
//    a) reCAPTCHA Enterprise or v3 site key registered in App Check, or
//    b) a debug token registered under App Check > Apps > Manage debug tokens.
//       On localhost, leaving everything empty prints a new debug token in the console.
export const APP_CHECK = {
  recaptchaEnterpriseKey: '6LdR3TcuAAAAAMqGcsRA8j8wtapGUEsK7pbhRTn8',
  recaptchaV3Key: '',
  debugToken: '',
};
