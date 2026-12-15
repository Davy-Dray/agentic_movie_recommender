import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { TMDB_IMAGE_BASE_URL } from "../catalog/catalog.constants";
import { MAX_ACTIVE_SHARE_LINKS, SHARE_SLUG_REGEX } from "./shares.constants";
import type {
  CreateShareLinkDto,
  PublicShareDetailDto,
  RevokeShareLinkResponseDto,
  ShareLinkDto,
  ShareLinksListResponseDto,
} from "./shares.dto";
import { type ResolvedShareLinkRow, SharesRepository } from "./shares.repository";

@Injectable()
export class SharesService {
  constructor(private readonly repo: SharesRepository) {}

  async createOrReuseLink(userId: string, dto: CreateShareLinkDto): Promise<ShareLinkDto> {
    if (dto.targetType === "watchlist" && dto.vibeSearchId !== undefined) {
      throw new BadRequestException({
        code: "INVALID_SHARE_TARGET",
        message: "vibeSearchId must be omitted when sharing a watchlist",
      });
    }
    if (dto.targetType === "vibe_search" && !dto.vibeSearchId) {
      throw new BadRequestException({
        code: "INVALID_SHARE_TARGET",
        message: "vibeSearchId is required when sharing a vibe search",
      });
    }

    const outcome = await this.repo.createOrReuseShareLink({
      userId,
      targetType: dto.targetType,
      vibeSearchId: dto.targetType === "vibe_search" ? (dto.vibeSearchId ?? null) : null,
      title: dto.title ?? null,
    });

    if (outcome.status === "user_inactive") {
      throw new ForbiddenException({
        code: "ACCOUNT_SCHEDULED_FOR_DELETION",
        message: "Your account is scheduled for deletion. Restore it from Account settings.",
      });
    }
    if (outcome.status === "vibe_not_found") {
      throw new NotFoundException({
        code: "VIBE_SEARCH_NOT_FOUND",
        message: "Vibe search not found",
      });
    }
    if (outcome.status === "limit_exceeded") {
      throw new HttpException(
        {
          code: "SHARE_LIMIT_EXCEEDED",
          message: `You can have at most ${MAX_ACTIVE_SHARE_LINKS} active share links. Revoke an older link from Account settings first.`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return this.toShareLinkDto(outcome.link);
  }

  async listLinks(userId: string): Promise<ShareLinksListResponseDto> {
    const links = await this.repo.listActiveLinks(userId);
    return {
      links: links.map((link) => this.toShareLinkDto(link)),
      maxActiveLinks: MAX_ACTIVE_SHARE_LINKS,
    };
  }

  async revokeLink(userId: string, shareId: string): Promise<RevokeShareLinkResponseDto> {
    const revoked = await this.repo.revokeLink(userId, shareId);
    if (!revoked) {
      throw new NotFoundException({
        code: "SHARE_LINK_NOT_FOUND",
        message: "Share link not found",
      });
    }
    return {
      id: shareId,
      revoked: true,
    };
  }

  async getPublicShare(slug: string): Promise<PublicShareDetailDto> {
    if (!SHARE_SLUG_REGEX.test(slug)) {
      throw new BadRequestException({
        code: "INVALID_SHARE_SLUG",
        message: "Invalid share link slug",
      });
    }

    const record = await this.repo.getPublicShareBySlug(slug);
    if (!record) {
      throw new NotFoundException({
        code: "SHARE_LINK_NOT_FOUND",
        message: "Share link not found or revoked",
      });
    }

    return {
      slug: record.slug,
      targetType: record.targetType,
      title: record.title,
      prompt: record.prompt,
      ownerDisplayName: record.ownerDisplayName,
      createdAt: record.createdAt.toISOString(),
      totalCount: record.totalCount,
      imageBaseUrl: TMDB_IMAGE_BASE_URL,
      items: record.items.map((item) => ({
        movie: {
          id: item.movie.id,
          tmdbId: item.movie.tmdbId,
          slug: item.movie.slug,
          title: item.movie.title,
          releaseYear: item.movie.releaseYear,
          runtimeMinutes: item.movie.runtimeMinutes,
          posterPath: item.movie.posterPath,
          genres: item.genres,
        },
        reason: item.reason,
        rank: item.rank,
      })),
    };
  }

  private toShareLinkDto(link: ResolvedShareLinkRow): ShareLinkDto {
    return {
      id: link.id,
      slug: link.slug,
      targetType: link.targetType,
      vibeSearchId: link.vibeSearchId,
      title: link.title,
      createdAt: link.createdAt.toISOString(),
    };
  }
}
