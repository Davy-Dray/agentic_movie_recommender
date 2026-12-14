import { Module } from "@nestjs/common";
import { ImportsController } from "./imports.controller";
import { ImportsCoreModule } from "./imports-core.module";

@Module({
  imports: [ImportsCoreModule.register({ withQueue: true })],
  controllers: [ImportsController],
  exports: [ImportsCoreModule],
})
export class ImportsHttpModule {}
