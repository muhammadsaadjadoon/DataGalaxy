# Dimensionality reduction for visualization

Lab problem 17: high-dimensional labelled data is given. Apply PCA, t-SNE and UMAP. Compare the class separability. Justify the choice of the visualization analytically.

| Task | Where |
|---|---|
| PCA, t-SNE and UMAP | Section 2 |
| Class separability | Sections 3 and 4 |
| Analytical justification | Sections 5 to 9 |

## 1. Data

| Data | Rows | Rows on the map | Dimensions | Classes |
|---|---:|---:|---:|---|
| Digits | 1,797 | 1,617 | 64 pixels | ten digits |
| Clothes | 6,000 | 3,000 | 784 pixels | ten kinds |
| Beans | 13,611 | 3,000 | 16 measurements | seven kinds |
| Deposits | 16,000 | 3,000 | 19 columns, 58 dimensions | yes or no |

All data are real. Sources are in [data/README.md](../data/README.md). Pixels keep their common scale. Other numbers were scaled to the same spread, and texts became yes or no columns. The methods never see the labels.

## 2. The methods

- **PCA** turns the cloud and looks from the side where it is widest. It was computed from the singular values of the centred table.
- **t-SNE** (perplexity 30, start from PCA) keeps the near neighbours of every point.
- **UMAP** (15 neighbours, minimum distance 0.1) ties a net between neighbours and lays it flat.

t-SNE and UMAP start from the first 50 principal components at most. Both used their usual settings. The prettiest map was not picked afterwards. Time for one map:

| Data | PCA | t-SNE | UMAP |
|---|---:|---:|---:|
| Digits | under 0.1 s | 7.9 s | 3.5 s |
| Clothes | 0.7 s | 18.3 s | 4.0 s |
| Beans | under 0.1 s | 18.5 s | 4.4 s |
| Deposits | under 0.1 s | 17.1 s | 4.5 s |

## 3. Class separability

**Main measure:** the 15 nearest points on the map guess the class of each point. The guess is the class that is most over-represented, and every class counts the same, so a rare class is not outvoted.

| Data | Dimensions | Classes | PCA | t-SNE | UMAP | All dimensions | Blind guessing |
|---|---:|---:|---:|---:|---:|---:|---:|
| Digits | 64 | 10 | 64.7% | **98.2%** | 97.6% | 97.6% | 10% |
| Clothes | 784 | 10 | 52.5% | **77.5%** | 75.3% | 80.0% | 10% |
| Beans | 16 | 7 | 87.0% | **92.6%** | **92.6%** | 93.4% | 14% |
| Deposits | 58 | 2 | **68.2%** | 66.5% | 66.2% | 67.7% | 50% |

Differences in percentage points, with a 95% range from redrawn rows:

| Data | t-SNE against PCA | UMAP against PCA | t-SNE against UMAP |
|---|---:|---:|---:|
| Digits | +33.5 (+31.5 to +35.3) | +32.9 (+30.8 to +34.7) | +0.6 (+0.2 to +1.1) |
| Clothes | +25.0 (+23.4 to +26.6) | +22.8 (+21.2 to +24.5) | +2.2 (+1.2 to +3.3) |
| Beans | +5.6 (+4.5 to +6.9) | +5.6 (+4.5 to +6.9) | −0.0 (−0.5 to +0.5) |
| Deposits | −1.7 (−3.9 to +0.7) | −2.0 (−4.6 to +0.2) | +0.3 (−1.9 to +2.5) |

- On the pictures, PCA is far behind. Two directions hold only 29% of all differences between the digits.
- On the beans, PCA is already good: two directions hold 82%.
- On the deposits, no method is clearly better, and even all dimensions reach only 67.7%. The classes overlap in the data, and no map can change that.
- A map can look slightly better than the full space (digits). It has removed some noise, but it has not added information.

Classes that are mixed in all dimensions: clothes: Coat with Pullover (20%), Pullover with Shirt (19%), Shirt with T-shirt (17%). Beans: Dermason with Sira (11%), Barbunya with Cali (8%), Cali with Horoz (3%).

**Two other measures:** straight borders (linear discriminant, tested on other rows) and the silhouette:

| Data | Measure | PCA | t-SNE | UMAP | All dimensions |
|---|---|---:|---:|---:|---:|
| Digits | Straight borders | 60.0% | **92.3%** | 90.5% | 95.6% |
| Digits | Silhouette | 0.11 | 0.54 | **0.61** | 0.16 |
| Clothes | Straight borders | 47.9% | 67.7% | **68.0%** | 78.6% |
| Clothes | Silhouette | −0.03 | 0.18 | **0.20** | 0.07 |
| Beans | Straight borders | 86.3% | 90.5% | **91.6%** | 92.0% |
| Beans | Silhouette | 0.35 | 0.41 | **0.44** | 0.25 |
| Deposits | Straight borders | 68.8% | 68.4% | **71.2%** | 71.5% |
| Deposits | Silhouette | **0.29** | 0.09 | 0.16 | 0.15 |

On digits, clothes and beans, the silhouette of t-SNE and UMAP is higher than in the real space. Both methods pull neighbours together, so this number flatters them. It should not be used alone.

## 4. How many components would PCA need?

Right guesses with the first components:

| Data | 1 | 2 | 3 | 5 | 10 | all |
|---|---:|---:|---:|---:|---:|---:|
| Digits | 38.2% | 64.7% | 78.6% | 91.8% | 97.0% | 97.6% |
| Clothes | 26.1% | 52.5% | 62.7% | 71.4% | 75.8% | 80.0% |
| Beans | 58.9% | 87.0% | 87.3% | 93.1% | 93.4% | 93.4% |
| Deposits | 63.4% | 68.2% | 68.1% | 68.2% | 68.7% | 67.7% |

PCA is not a bad method, but two of its components are too few for the pictures. With ten components it comes close to all dimensions (clothes: 75.8% against 80.0%).

## 5. Are neighbours and distances real?

| Data | Measure | PCA | t-SNE | UMAP |
|---|---|---:|---:|---:|
| Digits | Trustworthiness | 0.829 | **0.990** | 0.987 |
| Digits | Neighbours kept | 16% | **60%** | 54% |
| Digits | Distances kept | **0.59** | 0.53 | 0.40 |
| Digits | Same distances again | **1.00** | 0.99 | 0.82 |
| Clothes | Trustworthiness | 0.927 | **0.989** | 0.985 |
| Clothes | Neighbours kept | 21% | **55%** | 49% |
| Clothes | Distances kept | **0.91** | 0.72 | 0.65 |
| Clothes | Same distances again | **1.00** | 0.99 | 0.99 |
| Beans | Trustworthiness | 0.940 | **0.990** | 0.982 |
| Beans | Neighbours kept | 29% | **55%** | 48% |
| Beans | Distances kept | **0.96** | 0.85 | 0.85 |
| Beans | Same distances again | **1.00** | 0.98 | 0.97 |
| Deposits | Trustworthiness | 0.906 | **0.982** | 0.970 |
| Deposits | Neighbours kept | 21% | **47%** | 38% |
| Deposits | Distances kept | **0.85** | 0.51 | 0.69 |
| Deposits | Same distances again | **1.00** | 0.98 | 0.89 |

- **Trustworthiness:** near on the map means near in the data. 1 is perfect.
- **Neighbours kept:** share of the 15 true neighbours that are still among the 15 nearest.
- **Distances kept:** rank correlation of all distances in the data and on the map.
- **Same distances again:** the map was drawn again without 10% of the rows and with other random numbers.

t-SNE keeps neighbours best on all four data sets, PCA keeps distances best on all four.

## 6. Do the methods invent groups?

A cloud without any groups, with the same spread along every direction as the real data, was drawn with each method. The table shows the best silhouette that k-means finds. One round cloud has about 0.35, and above 0.5 it begins to look like groups.

| Data | PCA | t-SNE | UMAP |
|---|---:|---:|---:|
| Digits | 0.33 | 0.40 | 0.38 |
| Clothes | 0.35 | 0.40 | 0.42 |
| Beans | 0.37 | 0.42 | 0.43 |
| Deposits | 0.39 | 0.47 | 0.48 |

With the usual settings, no method invents strong groups. t-SNE and UMAP are a little more suggestive than PCA.

## 7. Are the islands the classes?

Each map was cut into its clearest groups, without the labels. The match is the adjusted mutual information with the classes (1: the same, 0: no relation).

| Data | Measure | PCA | t-SNE | UMAP |
|---|---|---:|---:|---:|
| Digits | Group strength | 0.43 | 0.64 | 0.78 |
| Digits | Match with the classes | 0.36 | 0.90 | 0.91 |
| Clothes | Group strength | 0.45 | 0.47 | 0.68 |
| Clothes | Match with the classes | 0.34 | 0.61 | 0.41 |
| Beans | Group strength | 0.49 | 0.50 | 0.63 |
| Beans | Match with the classes | 0.49 | 0.75 | 0.47 |
| Deposits | Group strength | 0.73 | 0.59 | 0.82 |
| Deposits | Match with the classes | 0.09 | 0.05 | 0.04 |

The deposits are the warning: clear islands, no relation to the label. The islands come from other columns, mostly from the economic figures of the month in which the bank called.

## 8. Settings

Right guesses / distances kept:

| Data | t-SNE 5 | t-SNE 30 | t-SNE 100 | UMAP 5 | UMAP 15 | UMAP 50 |
|---|---:|---:|---:|---:|---:|---:|
| Digits | 98.1% / 0.53 | 98.2% / 0.53 | 97.4% / 0.51 | 98.3% / 0.36 | 97.6% / 0.40 | 97.3% / 0.41 |
| Clothes | 78.0% / 0.72 | 77.5% / 0.72 | 76.1% / 0.73 | 76.2% / 0.66 | 75.3% / 0.65 | 73.7% / 0.65 |
| Beans | 92.4% / 0.74 | 92.6% / 0.85 | 92.0% / 0.89 | 92.5% / 0.79 | 92.6% / 0.85 | 92.4% / 0.88 |
| Deposits | 65.8% / 0.46 | 66.5% / 0.51 | 69.5% / 0.66 | 68.2% / 0.54 | 66.2% / 0.69 | 68.6% / 0.72 |

On the first three data sets, the classes separate almost equally well with every setting. Larger neighbourhoods often keep distances better.

## 9. Which map?

Seven criteria from 0 to 1:

- **Classes apart.** Right guesses from the 15 nearest points on the map, as a share of the best possible here. Guessing blindly is 0.
- **True neighbours.** Share of the 15 nearest points in the data that are still among the 15 nearest on the map.
- **True distances.** Rank correlation between all distances in the data and on the map.
- **Repeatable.** The map was drawn again with other random numbers and without 10% of the rows. The average of kept distances and kept neighbours.
- **Invents no groups.** A cloud without any groups was drawn. The less it looks like groups, the better.
- **Takes new rows.** A property of the method: PCA places new rows exactly, UMAP with an estimate, t-SNE not at all (the app puts them beside their neighbours).
- **Axes have a meaning.** A property of the method: the axes of PCA are sums of columns. The axes of t-SNE and UMAP mean nothing.

Each goal has weights. The result is the weighted average, nothing else. Where two methods are less than 0.03 apart, both are named:

| Goal | Weights | Digits | Clothes | Beans | Deposits |
|---|---|---|---|---|---|
| See if my classes differ | classes apart 50%, true neighbours 30%, repeatable 10%, invents no groups 10% | t-SNE 0.86 | t-SNE 0.82 | t-SNE 0.83, UMAP 0.81 | t-SNE 0.76, PCA 0.74 |
| Find unknown groups | true neighbours 40%, invents no groups 30%, repeatable 30% | t-SNE 0.78 | t-SNE 0.75 | t-SNE 0.74 | t-SNE 0.67 |
| See how far groups are apart | true distances 70%, repeatable 30% | PCA 0.69 | PCA 0.93 | PCA 0.96 | PCA 0.87 |
| Place new rows later | takes new rows 50%, classes apart 30%, true neighbours 20% | UMAP 0.81 | UMAP 0.78 | PCA 0.83 | PCA 0.84 |
| Explain the picture with columns | axes have a meaning 60%, true distances 20%, repeatable 20% | PCA 0.90 | PCA 0.98 | PCA 0.99 | PCA 0.95 |

**Justification:**

1. **To show if classes differ, t-SNE is the first choice** on these data, with UMAP close behind and much faster. It keeps the most true neighbours, and class separation is a question about neighbours.
2. **To say how far groups are apart, use PCA.** Its distances are the most faithful everywhere.
3. **To place new rows, use UMAP when the classes need a bent map**, and PCA when two directions are enough (beans, deposits).
4. **To explain the picture with columns, only PCA works.** The axes of the others have no meaning.
5. **Show the number, not only the map.** If even all dimensions cannot tell the classes apart, a map with clear islands shows something else.

The weights are a judgement, and the app lets everybody change them. The measurements behind them do not depend on it.

## 10. Limits

- The maps show at most 3,000 rows here. With many more rows, t-SNE and UMAP can look different.
- Two of the seven criteria are properties of the methods that were set by hand (new rows, meaning of the axes).
- Ranges cover the luck of the rows, not the luck of the random start. The second drawing in section 5 shows the latter.
- Guesses from neighbours are a measure of separation, not a classifier for real use.

## 11. Repeat it

```bash
cd backend
python ../scripts/make_results.py
```

This takes about five minutes on two cores.

## Sources

- L. van der Maaten, G. Hinton (2008). Visualizing Data using t-SNE. JMLR 9.
- L. McInnes, J. Healy, J. Melville (2018). UMAP: Uniform Manifold Approximation and Projection for Dimension Reduction. arXiv 1802.03426.
- J. Venna, S. Kaski (2001). Neighborhood Preservation in Nonlinear Projection Methods. ICANN.
- M. Wattenberg, F. Viégas, I. Johnson (2016). How to Use t-SNE Effectively. Distill.
- K. Pearson (1901). On Lines and Planes of Closest Fit to Systems of Points in Space. Philosophical Magazine 2.

© 2027 Muhammad Saad Jadoon. All rights reserved.
