import pool from '../config/db';

export interface BankAccountPayload {
    bank_name: string;
    account_number: string;
    account_holder: string;
}

export interface EwalletPayload {
    id?: string;
    provider?: string;
    wallet_name?: string;
    account_number?: string;
    phone?: string;
    account_holder?: string;
}

export interface UpdateSettingsPayload {
    bank_name?: string | null;
    account_number?: string | null;
    account_holder?: string | null;
    bank_accounts?: BankAccountPayload[] | string | null;
    ewallets?: EwalletPayload[] | string | null;
    e_wallets?: EwalletPayload[] | string | null;
    dana_number?: string | null;
    dana_holder?: string | null;
    qris_url?: string | null;
}

function parseEwallets(raw: unknown): any[] {
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string' && raw.trim()) {
        try {
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch (_) {
            return [];
        }
    }
    return [];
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
        const row = rows[0] || null;
        if (!row) return null;

        const parsedEwallets = parseEwallets(row.ewallets ?? row.e_wallets);
        const primaryDana =
            parsedEwallets.find(
                (w: any) => String(w?.provider ?? w?.wallet_name ?? '').trim().toUpperCase() === 'DANA'
            ) || parsedEwallets[0] || null;

        return {
            ...row,
            ewallets: parsedEwallets,
            dana_number: primaryDana
                ? String(primaryDana.account_number ?? primaryDana.phone ?? '')
                : null,
            dana_holder: primaryDana
                ? String(primaryDana.account_holder ?? '')
                : null,
        };
    }

    static async findSettingsById(id: number) {
        const [rows]: any = await pool.query(
            'SELECT * FROM app_settings WHERE id = ? LIMIT 1',
            [id]
        );
        return rows[0] || null;
    }

    static async updateSettingsById(id: number, data: UpdateSettingsPayload) {
        const current = await this.findSettingsById(id);

        const bankAccountsJson = Array.isArray(data.bank_accounts)
            ? JSON.stringify(data.bank_accounts)
            : typeof data.bank_accounts === 'string'
                ? data.bank_accounts
                : current?.bank_accounts
                    ? (typeof current.bank_accounts === 'string'
                        ? current.bank_accounts
                        : JSON.stringify(current.bank_accounts))
                    : JSON.stringify([]);

        const rawEwallets = data.ewallets !== undefined ? data.ewallets : data.e_wallets;
        const ewalletsList =
            rawEwallets !== undefined
                ? parseEwallets(rawEwallets)
                : parseEwallets(current?.ewallets ?? current?.e_wallets);
        const ewalletsJson = JSON.stringify(ewalletsList);

        const [result]: any = await pool.query(
            `
            UPDATE app_settings
            SET
                bank_name = ?,
                account_number = ?,
                account_holder = ?,
                bank_accounts = ?,
                qris_url = ?,
                ewallets = ?
            WHERE id = ?
            `,
            [
                data.bank_name !== undefined ? data.bank_name : (current?.bank_name ?? null),
                data.account_number !== undefined ? data.account_number : (current?.account_number ?? null),
                data.account_holder !== undefined ? data.account_holder : (current?.account_holder ?? null),
                bankAccountsJson,
                data.qris_url !== undefined ? data.qris_url : (current?.qris_url ?? null),
                ewalletsJson,
                id,
            ]
        );

        return result;
    }
}