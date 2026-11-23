import {BadRequestException} from '@nestjs/common';
export function uuid(value:unknown):string{
 if(typeof value!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))throw new BadRequestException('Identificador inválido');return value.toLowerCase();
}
