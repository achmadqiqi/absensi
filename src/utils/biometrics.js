// Helpers to convert ArrayBuffer to Base64 and vice-versa
const bufferToBase64 = (buffer) => {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
};

const base64ToBuffer = (base64) => {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
};

/**
 * Check if the browser and device support WebAuthn biometric login
 */
export const checkBiometricsSupport = async () => {
  if (!window.PublicKeyCredential) {
    return false;
  }
  try {
    const available = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    return available;
  } catch (err) {
    console.error("Biometrics support check error:", err);
    return false;
  }
};

/**
 * Register a new biometric fingerprint/FaceID credentials for an employee
 */
export const registerBiometrics = async (employeeId, employeeName) => {
  try {
    const challenge = new Uint8Array(32);
    window.crypto.getRandomValues(challenge);

    const userId = new Uint8Array(16);
    window.crypto.getRandomValues(userId);

    const rpId = window.location.hostname === '127.0.0.1' ? 'localhost' : window.location.hostname;

    const publicKeyOptions = {
      challenge: challenge,
      rp: {
        name: "Raga Pool Presensi",
        id: rpId
      },
      user: {
        id: userId,
        name: employeeId,
        displayName: employeeName
      },
      pubKeyCredParams: [
        { type: "public-key", alg: -7 },   // ES256
        { type: "public-key", alg: -257 }  // RS256
      ],
      authenticatorSelection: {
        authenticatorAttachment: "platform", // FaceID/TouchID/Windows Hello
        userVerification: "required"
      },
      timeout: 60000
    };

    const credential = await navigator.credentials.create({
      publicKey: publicKeyOptions
    });

    if (!credential) {
      return { success: false, error: 'Tidak mendapatkan kredensial dari perangkat.' };
    }

    const credIdBase64 = bufferToBase64(credential.rawId);

    // Save to localStorage
    const savedCredsRaw = localStorage.getItem('employee_biometrics') || '[]';
    const savedCreds = JSON.parse(savedCredsRaw);

    // Remove existing credential for this employee (if any) to keep it clean
    const filteredCreds = savedCreds.filter(c => c.employeeId !== employeeId);

    filteredCreds.push({
      employeeId,
      employeeName,
      credentialId: credIdBase64
    });

    localStorage.setItem('employee_biometrics', JSON.stringify(filteredCreds));
    return { success: true };

  } catch (err) {
    console.error("Error registering biometrics:", err);
    return { success: false, error: err.message, name: err.name };
  }
};

/**
 * Authenticate using biometric fingerprint/FaceID
 * Returns the employeeId and employeeName if successful, or null if failed
 */
export const authenticateBiometrics = async () => {
  try {
    const savedCredsRaw = localStorage.getItem('employee_biometrics') || '[]';
    const savedCreds = JSON.parse(savedCredsRaw);

    if (savedCreds.length === 0) {
      return { success: false, error: "Belum ada sidik jari terdaftar di perangkat ini. Daftarkan sidik jari Anda terlebih dahulu." };
    }

    const challenge = new Uint8Array(32);
    window.crypto.getRandomValues(challenge);

    const rpId = window.location.hostname === '127.0.0.1' ? 'localhost' : window.location.hostname;

    const allowCredentials = savedCreds.map(cred => ({
      type: "public-key",
      id: base64ToBuffer(cred.credentialId)
    }));

    const requestOptions = {
      challenge: challenge,
      rpId: rpId,
      allowCredentials: allowCredentials,
      userVerification: "required",
      timeout: 60000
    };

    const assertion = await navigator.credentials.get({
      publicKey: requestOptions
    });

    if (!assertion) {
      return { success: false, error: 'Verifikasi sidik jari ditolak atau dibatalkan.' };
    }

    const assertedRawIdB64 = bufferToBase64(assertion.rawId);
    
    // Find matching saved credential
    const matched = savedCreds.find(c => c.credentialId === assertedRawIdB64);
    if (matched) {
      return {
        success: true,
        employeeId: matched.employeeId,
        employeeName: matched.employeeName
      };
    }

    return { success: false, error: 'Sidik jari tidak cocok dengan data terdaftar di perangkat ini.' };

  } catch (err) {
    console.error("Error authenticating biometrics:", err);
    return { success: false, error: err.message, name: err.name };
  }
};
