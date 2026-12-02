import { NextResponse } from 'next/server';

export async function safeParseJson(
  request: Request
): Promise<{ ok: true; data: unknown } | { ok: false; response: NextResponse }> {
  try {
    const data = await request.json();
    if (data === null || typeof data !== 'object' || Array.isArray(data)) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'O corpo da requisição deve ser um objeto JSON válido.' },
          { status: 400 }
        ),
      };
    }
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'JSON inválido no corpo da requisição.' },
        { status: 400 }
      ),
    };
  }
}
