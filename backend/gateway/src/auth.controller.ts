import { Body, Controller, Get, Post, Req, Res, Inject } from "@nestjs/common";
import { IdentityClient } from "./identity-client";
import { AuthLimits } from "./rate-limit";
@Controller("auth")
export class AuthController {
  constructor(
    @Inject(IdentityClient) private readonly identity: IdentityClient,
    @Inject(AuthLimits) private readonly limits: AuthLimits,
  ) {}
  private async forward(action: string, body: unknown, req: any, res: any) {
    res.setHeader("Cache-Control", "no-store");
    this.limits.check(
      action,
      req.socket.remoteAddress ?? "unknown",
      (body as { email?: unknown })?.email,
    );
    const result = await this.identity.call(
      action,
      body,
      typeof req.headers.authorization === "string"
        ? req.headers.authorization
        : undefined,
    );
    res.status(result.status);
    if (result.status === 204) res.end();
    else res.json(result.body);
  }
  @Post("register") register(
    @Body() body: unknown,
    @Req() req: any,
    @Res() res: any,
  ) {
    return this.forward("register", body, req, res);
  }
  @Post("login") login(
    @Body() body: unknown,
    @Req() req: any,
    @Res() res: any,
  ) {
    return this.forward("login", body, req, res);
  }
  @Post("refresh") refresh(
    @Body() body: unknown,
    @Req() req: any,
    @Res() res: any,
  ) {
    return this.forward("refresh", body, req, res);
  }
  @Post("logout") logout(
    @Body() body: unknown,
    @Req() req: any,
    @Res() res: any,
  ) {
    return this.forward("logout", body, req, res);
  }
  @Get("me") me(@Req() req: any, @Res() res: any) {
    return this.forward("me", undefined, req, res);
  }
  @Post('payment-authorization') authorize(@Body() body:unknown,@Req() req:any,@Res() res:any){return this.forward('payment-authorization',body,req,res);}
}
