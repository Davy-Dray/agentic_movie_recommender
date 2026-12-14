import { BullModule } from "@nestjs/bullmq";
import { type DynamicModule, Module } from "@nestjs/common";
import { LETTERBOXD_IMPORT_QUEUE } from "./imports.constants";
import { ImportsRepository } from "./imports.repository";
import { ImportsService } from "./imports.service";

@Module({})
// biome-ignore lint/complexity/noStaticOnlyClass: NestJS DynamicModule requires a static factory method on the module class
export class ImportsCoreModule {
  static register(options: { withQueue?: boolean } = {}): DynamicModule {
    const withQueue = options.withQueue ?? true;
    const queueImports = withQueue
      ? [BullModule.registerQueue({ name: LETTERBOXD_IMPORT_QUEUE })]
      : [];

    return {
      module: ImportsCoreModule,
      imports: queueImports,
      providers: [ImportsRepository, ImportsService],
      exports: [...queueImports, ImportsRepository, ImportsService],
    };
  }
}
