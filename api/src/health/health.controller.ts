import { Controller, Get } from '@nestjs/common';
import { DataSource } from 'typeorm/data-source/index.js';

@Controller('health')
export class HealthController {
    constructor(private readonly datasource: DataSource) {}
    @Get()
    async check(){
        try {
            await this.datasource.query('SELECT 1');
            return this.checkHealth();
        } catch (error) {
            return {status: 'error', database: 'down', timestamp: new Date().toISOString()};
        }
    }
    checkHealth(): {status: string, database: string, timestamp: string} {
        return {status: 'ok', database: 'up', timestamp: new Date().toISOString()};
    }
}
