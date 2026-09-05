import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { IncentivesService } from './incentives.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Role } from '../../common/enums/role.enum';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { CreateIncentivePayoutDto } from './dto/create-incentive-payout.dto';

@ApiTags('Incentives')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('incentives')
export class IncentivesController {
  constructor(private incentivesService: IncentivesService) {}

  @Get('wallet/me')
  @ApiOperation({ summary: 'Get my incentive wallet summary' })
  getMyWallet(@CurrentUser() currentUser: any) {
    return this.incentivesService.getWallet(currentUser.id);
  }

  @Get('wallet/me/transactions')
  @ApiOperation({ summary: 'My incentive transaction history' })
  @ApiQuery({ name: 'year', required: false })
  @ApiQuery({ name: 'month', required: false })
  getMyTransactions(
    @CurrentUser() currentUser: any,
    @Query() query: PaginationDto & { year?: number; month?: number },
  ) {
    return this.incentivesService.getTransactions(currentUser.id, query);
  }

  @Get('wallet/me/payouts')
  @ApiOperation({ summary: 'My incentive payout history' })
  getMyPayouts(@CurrentUser() currentUser: any, @Query() query: PaginationDto) {
    return this.incentivesService.getPayouts(currentUser.id, query);
  }

  @Get('wallets')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN)
  @ApiOperation({ summary: 'Management dashboard: every employee\'s incentive wallet at a glance' })
  @ApiQuery({ name: 'search', required: false, description: 'Match against name, employee code, or email' })
  @ApiQuery({ name: 'role', required: false, description: 'Filter by role name, e.g. SALES_PERSON' })
  listWallets(@Query() query: PaginationDto & { role?: string }) {
    return this.incentivesService.listWallets(query);
  }

  @Get('wallet/:userId')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN)
  @ApiOperation({ summary: "Get an employee's incentive wallet summary (admin)" })
  getWallet(@Param('userId') userId: string) {
    return this.incentivesService.getWallet(userId);
  }

  @Get('wallet/:userId/transactions')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN)
  @ApiOperation({ summary: "Get an employee's incentive transaction history (admin)" })
  @ApiQuery({ name: 'year', required: false })
  @ApiQuery({ name: 'month', required: false })
  getTransactions(
    @Param('userId') userId: string,
    @Query() query: PaginationDto & { year?: number; month?: number },
  ) {
    return this.incentivesService.getTransactions(userId, query);
  }

  @Get('wallet/:userId/payouts')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN)
  @ApiOperation({ summary: "Get an employee's incentive payout history (admin)" })
  getPayouts(@Param('userId') userId: string, @Query() query: PaginationDto) {
    return this.incentivesService.getPayouts(userId, query);
  }

  @Post('wallet/:userId/payouts')
  @Roles(Role.SUPER_ADMIN, Role.ADMIN)
  @ApiOperation({ summary: "Pay out (fully or partially) an employee's incentive wallet balance" })
  createPayout(
    @Param('userId') userId: string,
    @CurrentUser() currentUser: any,
    @Body() dto: CreateIncentivePayoutDto,
  ) {
    return this.incentivesService.createPayout(userId, currentUser.id, dto);
  }
}
