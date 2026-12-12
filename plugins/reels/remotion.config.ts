// Used by Remotion Studio ("reels preview"); renders use the same override programmatically.
import { Config } from '@remotion/cli/config';
import { reelsWebpackOverride } from './core/src/webpack-override.ts';

Config.overrideWebpackConfig(reelsWebpackOverride());
