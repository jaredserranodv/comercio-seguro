import {Controller,Get,Query,Param,Req,Res,Inject} from '@nestjs/common';
import {StoreClient} from './store-client';
import {AuthLimits} from './rate-limit';
@Controller('products')
export class ProductsController {
  constructor(@Inject(StoreClient) private readonly store:StoreClient,@Inject(AuthLimits) private readonly limits:AuthLimits) {}
  private async forward(id:string|undefined,query:Record<string,unknown>,req:any,res:any) {
    res.setHeader('Cache-Control','no-store');
    this.limits.check('products',req.socket.remoteAddress??'unknown',undefined);
    const result=await this.store.call(id,query);res.status(result.status).json(result.body);
  }
  @Get() list(@Query() query:Record<string,unknown>,@Req() req:any,@Res() res:any){return this.forward(undefined,query,req,res);}
  @Get(':id') detail(@Param('id') id:string,@Query() query:Record<string,unknown>,@Req() req:any,@Res() res:any){return this.forward(id,query,req,res);}
}
