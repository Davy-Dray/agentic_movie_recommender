import { Module } from "@nestjs/common";
import { CatalogCoreModule } from "../catalog/catalog-core.module";
import { GeminiVibeService } from "./gemini-vibe.service";
import { VibesController } from "./vibes.controller";
import { VibesRepository } from "./vibes.repository";
import { VibesService } from "./vibes.service";

@Module({
  imports: [CatalogCoreModule.register({ withQueue: true })],
  controllers: [VibesController],
  providers: [GeminiVibeService, VibesRepository, VibesService],
  exports: [VibesService],
})
export class VibesModule {}
