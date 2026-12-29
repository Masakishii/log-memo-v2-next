import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserFromRequest, isSelfRegisterEnabled } from '@/lib/auth';
import { publicUser } from '@/lib/users';

export async function GET(req: NextRequest) {
  const user = await getAuthUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  return NextResponse.json({
    user: publicUser(user),
    selfRegister: isSelfRegisterEnabled(),
  });
}
