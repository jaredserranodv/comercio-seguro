import {
  Controller,
  Post,
  Get,
  Body,
  Headers,
  Param,
  Inject,
  Res,
  Header,
  Query,
} from "@nestjs/common";
import { OrderService } from "./order-service";
@Controller("orders")
export class OrdersController {
  constructor(@Inject(OrderService) private readonly orders: OrderService) {}
  @Get()
  @Header('Cache-Control','no-store')
  list(@Headers('authorization') token: unknown, @Query() query: Record<string,unknown>) {
    return this.orders.list(token,query);
  }
  @Post() async create(
    @Headers("authorization") token: unknown,
    @Headers("idempotency-key") key: unknown,
    @Body() body: unknown,
    @Res() res: any,
  ) {
    res.setHeader("Cache-Control", "no-store");
    const result = await this.orders.create(token, key, body);
    res.status(result.status).json(result.order);
  }
  @Get(":id")
  @Header("Cache-Control", "no-store")
  get(@Headers("authorization") token: unknown, @Param("id") id: string) {
    return this.orders.get(token, id);
  }
  @Post(":id/cancel") async cancel(
    @Headers("authorization") token: unknown,
    @Param("id") id: string,
    @Res() res: any,
  ) {
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(await this.orders.cancel(token, id));
  }
}
