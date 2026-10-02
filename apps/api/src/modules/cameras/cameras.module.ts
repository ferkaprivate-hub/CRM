import { Module } from '@nestjs/common';
import { CameraGatewayService } from './camera-gateway.service';
import { CamerasController } from './cameras.controller';
import { CamerasService } from './cameras.service';
import { RoomsService } from './rooms.service';

@Module({
  controllers: [CamerasController],
  providers: [RoomsService, CamerasService, CameraGatewayService],
  exports: [RoomsService],
})
export class CamerasModule {}
