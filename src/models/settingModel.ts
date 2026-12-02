import pool from '../config/db';

export interface BankAccountPayload {
    bank_name: string;
    account_number: string;
    account_holder: string;
}

export interface UpdateSettingsPayload {
    bank_name?: string | null;
    account_number?: string | null;
    account_holder?: string | null;
    bank_accounts?: BankAccountPayload[] | string | null;
    qris_url?: string | null;
}

export class SettingsModel {
    // --- Bagian Ganti Password (tabel users) ---
    static async findById(id: number) {
        const [rows]: any = await pool.query(
            'SELECT id, username, password FROM users WHERE id = ?',
            [id]
        );
        return rows[0];
    }

    static async updatePassword(id: number, hashedPassword: string) {
        const [result] = await pool.query(
            'UPDATE users SET password = ? WHERE id = ?',
            [hashedPassword, id]
        );
        return result;
    }

    // --- Bagian Pengaturan Rekening & QRIS (tabel app_settings) ---
    static async getSettings() {
        const [rows]: any = await pool.query(
            'SELECT * FROM app_settings ORDER BY id ASC LIMIT 1'
        );
        return rows[0] || null;
    }

    static async findSettingsById(id: number) {
        const [rows]: any = await pool.query(
            'SELECT * FROM app_settings WHERE id = ? LIMIT 1',
            [id]
        );
        return rows[0] || null;
    }

    static async updateSettingsById(id: number, data: UpdateSettingsPayload) {
        const bankAccountsJson = Array.isArray(data.bank_accounts)
            ? JSON.stringify(data.bank_accounts)
            : typeof data.bank_accounts === 'string'
                ? data.bank_accounts
                : JSON.stringify([]);

        const [result]: any = await pool.query(
            `
            UPDATE app_settings
            SET
                bank_name = ?,
                account_number = ?,
                account_holder = ?,
                bank_accounts = ?,
                qris_url = ?
            WHERE id = ?
            `,
            [
                data.bank_name ?? null,
                data.account_number ?? null,
                data.account_holder ?? null,
                bankAccountsJson,
                data.qris_url ?? null,
                id,
            ]
        );

        return result;
    }
}