import { type ExecutionContext, createParamDecorator } from '@nestjs/common';
import type { AuthenticatedPrincipal } from '../../modules/auth/jwt.types';

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedPrincipal =>
    ctx.switchToHttp().getRequest().principal,
);
