use std::{ptr, slice};
use windows_sys::Win32::{
    Foundation::LocalFree,
    Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    },
};

fn transform(bytes: &[u8], protect: bool) -> Result<Vec<u8>, String> {
    let input = CRYPT_INTEGER_BLOB {
        cbData: u32::try_from(bytes.len()).map_err(|_| "台帳の容量を超えています。")?,
        pbData: bytes.as_ptr().cast_mut(),
    };
    let mut output = CRYPT_INTEGER_BLOB { cbData: 0, pbData: ptr::null_mut() };
    let result = unsafe {
        if protect {
            CryptProtectData(&input, ptr::null(), ptr::null(), ptr::null(), ptr::null(),
                CRYPTPROTECT_UI_FORBIDDEN, &mut output)
        } else {
            CryptUnprotectData(&input, ptr::null_mut(), ptr::null(), ptr::null(), ptr::null(),
                CRYPTPROTECT_UI_FORBIDDEN, &mut output)
        }
    };
    if result == 0 || output.pbData.is_null() {
        return Err("Windowsの保護データを読み書きできません。この端末の同じWindowsユーザーで確認してください。".into());
    }
    // DPAPI owns the allocation until LocalFree. Copy it before freeing it.
    let data = unsafe {
        let copy = slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        LocalFree(output.pbData.cast());
        copy
    };
    Ok(data)
}

pub fn protect(bytes: &[u8]) -> Result<Vec<u8>, String> { transform(bytes, true) }
pub fn unprotect(bytes: &[u8]) -> Result<Vec<u8>, String> { transform(bytes, false) }

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn protects_and_restores_under_the_current_windows_user() {
        let plaintext = b"synthetic-workspace-fixture";
        let ciphertext = protect(plaintext).unwrap();
        assert!(!ciphertext.windows(plaintext.len()).any(|part| part == plaintext));
        assert_eq!(unprotect(&ciphertext).unwrap(), plaintext);
        assert!(unprotect(&ciphertext[..10]).is_err());
    }
}
