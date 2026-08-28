import { Controller, Get, Query } from '@nestjs/common';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { SearchService } from './search.service';

class SearchQueryDto {
  @IsString() @MinLength(1) @MaxLength(100)
  q: string;
}

@Controller('search')
export class SearchController {
  constructor(private readonly service: SearchService) {}

  @Get()
  search(@Query() query: SearchQueryDto) {
    return this.service.search(query.q);
  }
}
