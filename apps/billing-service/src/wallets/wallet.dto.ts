import {
  IsInt,
  IsString,
  MaxLength,
  MinLength,
  NotEquals,
} from 'class-validator';

export class AdjustWalletDto {
  @IsString()
  @MinLength(1)
  userId!: string;

  @IsInt()
  @NotEquals(0)
  amount!: number;

  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;
}
