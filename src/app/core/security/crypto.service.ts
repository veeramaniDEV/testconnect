import { Injectable } from '@angular/core';
import * as CryptoJS from 'crypto-js';

@Injectable({
  providedIn: 'root'
})
export class CryptoService {

  // Legacy compatibility only.
  // This value is NOT secret when included in Angular.
  private readonly encryptionKey = '1239;[pewGKG)NisarFidesTech';

  private readonly iv = CryptoJS.enc.Hex.parse(
    '1234567890ABCDEF'
  );

  encryptPassword(password: string): string {

    const key = CryptoJS.enc.Utf8.parse(
      this.encryptionKey.substring(0, 8)
    );

    const encrypted = CryptoJS.DES.encrypt(
      CryptoJS.enc.Utf8.parse(password),
      key,
      {
        iv: this.iv,
        mode: CryptoJS.mode.CBC,
        padding: CryptoJS.pad.Pkcs7
      }
    );

    return encrypted.ciphertext.toString(
      CryptoJS.enc.Base64
    );
  }
}
