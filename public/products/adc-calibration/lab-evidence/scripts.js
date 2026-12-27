// Each quantitative statement uses a named field from the validated calculation.
globalThis.DefenseBook={
  corners:{
    en:{
      title:'What sets the ripple bound?',
      evidence:'Analytical buck model · no bench measurements',
      pitch:[
        ['Question','I wanted to know when a buck converter would show the largest output ripple. I swept {count} combinations of design, input voltage, load, inductance and capacitor ESR.'],
        ['Decision','The key was checking the conduction mode first. In {dcm} cases the inductor current reached zero. For those cases I integrated the capacitor current over the shorter conduction interval.'],
        ['Finding','The largest bound was {peak} on design B at {vin}. It appeared at both {load0} and {load1}. In continuous conduction, the current swing stayed the same as the average load changed.'],
        ['Next step','I added the capacitor and ESR contributions conservatively. Their peaks can occur at different times. On a board I would check both tied loads and look for pulse skipping at light load.']
      ],
      deep:[
        ['Classify before summing','I compared the load with half the continuous current swing. Below this boundary I used the discontinuous charge integral. That branch covers {dcm} of {count} cases.'],
        ['Rebuild the peak','At {vin}, {l} and {freq}, the inductor swing is {current}. The effective {c} capacitor contributes {capTerm}. The {esr} series resistance contributes {esrTerm}. Adding unrounded terms gives {peak}.'],
        ['Explain the tie','At {load0} and {load1} the peak cases stay in continuous conduction. The fixed-frequency model gives the same current swing and the same ripple bound at both loads.']
      ],
      followup:[
        ['Why call it a bound?','I added the magnitudes of the capacitor and ESR excursions. The terms can peak at different times. The model gives {peak} as a conservative sum for this grid.'],
        ['What would go wrong with a CCM-only sweep?','It would apply the continuous triangular-current formula to {dcm} cases with a zero-current interval. I use the charge integral for those points.'],
        ['What would you check first on hardware?','I would compare the ripple at {vin} under {load0} and {load1}, verify the effective capacitance and inspect the switching pattern. The model alone cannot establish board performance.']
      ]
    },
    zh:{
      title:'降压电路的纹波上界由什么决定？',
      evidence:'降压解析模型 · 无实板测量',
      pitch:[
        ['问题','我想知道降压电路在哪些条件下输出纹波最大。我把设计方案、输入电压、负载、电感偏差和电容等效串联电阻组合起来，一共计算了 {count} 个角点。'],
        ['方法','关键是先判断导通模式。有 {dcm} 个角点的电感电流会降到零。我对这些角点单独计算电容充电期间的电荷量。'],
        ['发现','最大纹波上界是 {peak}，出现在方案 B、输入 {vin} 的条件下。负载为 {load0} 和 {load1} 时结果并列。两个角点都处于连续导通，平均负载变了，电流摆幅却相同。'],
        ['验证计划','我把电容项和电阻项的幅值相加，得到偏保守的上界，因为两项的峰值可能错开。实板验证时，我会先比较这两个负载，再检查轻载时有没有跳脉冲。']
      ],
      deep:[
        ['先判断导通模式','以连续导通电流摆幅的一半为边界。低于边界时，对断续导通期间的电容电流积分。{count} 个角点里有 {dcm} 个走这条计算分支。'],
        ['复算最大值','输入 {vin}，电感 {l}，开关频率 {freq}，算得电感电流摆幅 {current}。有效电容 {c} 对应 {capTerm}，串联电阻 {esr} 对应 {esrTerm}。用未舍入的数值相加，得到 {peak}。'],
        ['解释并列','{load0} 和 {load1} 下的峰值角点都处于连续导通。固定频率模型给出相同的电流摆幅，因此纹波上界相同。']
      ],
      followup:[
        ['为什么叫上界？','我直接相加电容项和电阻项的幅值。两项的峰值可能错开，所以 {peak} 是这组角点的保守计算结果。'],
        ['全用连续导通公式有什么问题？','有 {dcm} 个角点出现零电流区间。套用连续三角波公式会忽略这个区间，我对这些点单独算电荷量。'],
        ['实板上先验证什么？','我会在 {vin} 下比较 {load0} 和 {load1} 的纹波，核对有效电容并观察开关波形。模型本身无法证明实板性能。']
      ]
    }
  },
  bias12:{
    en:{
      title:'Can a perfect correlation hide bias?',
      evidence:'Synthetic voltage pairs · separate synthetic calibration',
      pitch:[
        ['Question','I used {count} synthetic voltage pairs to ask whether correlation alone could catch an ADC offset. The first run looked ideal. Across {pairs} pairs, Pearson’s correlation was {r}.'],
        ['Check','I subtracted the meter reading from the ADC reading for each pair. Every difference was {bias}. A constant shift disappears when correlation centers each channel, so the perfect correlation was entirely consistent with that error.'],
        ['Decision','I checked the mean difference at each load against a {limit} review threshold. All {flags} loads triggered review.'],
        ['Scope','I also checked a separate calibration example against a held-out reference. That exercise tests the correction on a single unseen point. I kept it separate from the original pairs and would need independent instrument data to assess accuracy.']
      ],
      deep:[
        ['Check one pair','The first ADC reading minus the meter reading gives {delta}. Across {pairs} pairs the average stays at {bias}. Centering removes the constant term from Pearson’s calculation, leaving r = {r}.'],
        ['Choose the right unit of review','I screened the absolute mean difference by load against {limit}. The result was {flags} flagged loads. A single outlier can shift a mean, so I also inspect the individual differences.'],
        ['Keep the holdout separate','The independent fit gives gain {gain} and intercept {offset}. Inverting that line on the {ref} holdout changes its error from {before} to {after}. I never applied that fit to the paired study.']
      ],
      followup:[
        ['Could the meter be wrong?','Yes. The {bias} is a difference between channels. Identifying the source would require a traceable reference and a separate uncertainty budget.'],
        ['Why does the correlation look perfect?','Each centered ADC value matches its centered meter value. The offset cancels, leaving r = {r}. The paired mean still exposes {bias}.'],
        ['Does calibration solve the problem?','The {ref} holdout residual is {after} in an independent example. It gives no direct evidence that the original ADC readings were corrected.']
      ]
    },
    zh:{
      title:'完全相关为什么仍可能有偏差？',
      evidence:'合成电压读数 · 独立合成校准示例',
      pitch:[
        ['问题','我用 {count} 对合成电压读数，检验相关系数能否发现 ADC 偏移。第一组的 {pairs} 对读数看起来非常理想，皮尔逊相关系数等于 {r}。'],
        ['核对','我把每一对里的 ADC 读数减去万用表读数，发现差值全部是 {bias}。计算相关系数时，每个通道都会减掉自身的均值，固定偏移也就被消掉了。'],
        ['判断','接着我按负载分别计算平均偏差，并用 {limit} 作为排查阈值。结果 {flags} 档负载全部超限。'],
        ['边界','我还在独立的校准示例里保留了一个未参与拟合的参考点。它只能检验这次校正对该点的效果。我没有把校准结果套回原始读数，仪器准确度仍需独立实测。']
      ],
      deep:[
        ['从一对读数开始','第一对 ADC 减去万用表读数为 {delta}。{pairs} 对的平均偏差仍为 {bias}。中心化消掉固定项，所以相关系数等于 {r}。'],
        ['按负载筛查','各档平均偏差的绝对值与 {limit} 比较，{flags} 档触发排查。个别异常值也会影响均值，所以还要查看每一对差值。'],
        ['独立留出验证','单独的校准拟合得到斜率 {gain}、截距 {offset}。把 {ref} 留出点代入反函数，偏差由 {before} 变为 {after}。原配对实验没有使用这条校准线。']
      ],
      followup:[
        ['会不会是万用表有偏差？','有可能。{bias} 描述通道之间的差异。定位来源还需要可溯源参考和独立的不确定度评估。'],
        ['为什么相关系数这么高？','各自减去均值后，两路读数重合，相关系数为 {r}。逐对相减仍能看到 {bias} 的偏移。'],
        ['校准后问题解决了吗？','独立示例在 {ref} 留出点的残差是 {after}，它不能证明原实验里的 ADC 读数已经得到校正。']
      ]
    }
  },
  tolerance:{
    en:{
      title:'Where does RF matching lose margin?',
      evidence:'Small-signal model · discrete samples only',
      pitch:[
        ['Question','I wanted to see whether a good nominal RF match would survive component variation. I used the saved small-signal sweep and screened the minimum return loss across {samples} in-band frequencies.'],
        ['Method','I varied the input capacitor, the input and output inductors and the damping resistors by plus or minus {shift}. Both resistors moved together. That gave {endpoints} endpoint combinations, with nominal kept separate.'],
        ['Finding','At the input, {input} endpoints fell below {floor}. At the output, {output} did. With every component low, the input minimum fell to {low} at {edge}.'],
        ['Scope','That makes the lower band edge my first place to investigate. Endpoint counts do not establish manufacturing yield. I would also review stability separately before drawing conclusions about a board.']
      ],
      deep:[
        ['Define the screen','Higher return loss means a smaller reflected wave. I used the minimum of {samples} sampled points per port and flagged values below {floor}.'],
        ['Isolate the weak edge','The nominal input minimum is {nominal}. With all components {shift} low it becomes {low} at {edge}. I compared actual samples without interpolating between them.'],
        ['Separate the ports','Of {endpoints} endpoints, {input} miss at the input and {output} miss at the output. Damping resistors move together. Independent resistor variation and board parasitics would require additional cases.']
      ],
      followup:[
        ['Is this a predicted failure rate?','No. The {endpoints} endpoints are deliberate combinations with no probability weights. I would need distributions and correlations to estimate yield.'],
        ['What if the minimum lies between samples?','The {low} minimum is limited to the sampled grid. I would obtain denser data around {edge} and check the revised minimum.'],
        ['Does a good match imply stability?','No. The {floor} screen only tests return loss. Stability requires a separate assessment of the active device and network across frequency and termination conditions.']
      ]
    },
    zh:{
      title:'射频匹配在哪个频点丢失裕量？',
      evidence:'小信号模型 · 仅限离散频点',
      pitch:[
        ['问题','我想验证标称匹配良好的射频电路，在元件参数变化后还能保留多少裕量。我使用已有的小信号扫频结果，取带内 {samples} 个频点的最小回波损耗。'],
        ['方法','输入电容、输入电感、输出电感和阻尼电阻分别取正负 {shift} 的偏移，两侧电阻同步变化。这样得到 {endpoints} 组端点组合，标称工况单独列出。'],
        ['发现','输入端有 {input} 组低于 {floor}，输出端有 {output} 组。所有参数同时偏低时，输入端在 {edge} 降到 {low}。'],
        ['边界','因此我会优先核查频带低端。端点计数无法推算量产良率，实板判断还需要单独评估稳定性。']
      ],
      deep:[
        ['定义筛选条件','回波损耗越大，反射波越小。每个端口取带内 {samples} 个采样点的最小值，低于 {floor} 时标记。'],
        ['定位薄弱频点','输入端标称最小值为 {nominal}。所有元件同时降低 {shift} 后，最小值变为 {edge} 处的 {low}。比较只使用已有采样点。'],
        ['区分端口','{endpoints} 组端点中，输入端有 {input} 组未达标，输出端有 {output} 组。两侧阻尼电阻同步变化，独立变化及电路板寄生效应需要另做分析。']
      ],
      followup:[
        ['这能推算失效率吗？','不能。{endpoints} 组端点是人为选取的组合，没有概率权重。估算良率还需要元件参数的分布和相关性。'],
        ['如果最低点在两个频点之间呢？','{low} 是采样范围内的最小值。我会在 {edge} 附近取得更密集的频率数据，再检查最小值。'],
        ['匹配好就一定稳定吗？','不能这样推断。{floor} 只用于筛选回波损耗，稳定性还需要结合有源器件和网络，在不同频率及端接条件下独立评估。']
      ]
    }
  }
};
