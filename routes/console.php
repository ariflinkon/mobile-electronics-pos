<?php

use Illuminate\Support\Facades\Schedule;

Schedule::command('gadget:messages')->everyMinute()->withoutOverlapping(10);
Schedule::command('gadget:remind')->dailyAt('10:00')->withoutOverlapping(60);
Schedule::command('gadget:backup')->dailyAt('03:10')->withoutOverlapping(120);
Schedule::command('gadget:drives')->everyFifteenMinutes()->between('1:00', '6:00')->withoutOverlapping(60);
